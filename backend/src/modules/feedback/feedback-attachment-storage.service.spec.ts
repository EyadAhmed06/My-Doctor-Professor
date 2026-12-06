import { ConfigService } from '@nestjs/config';
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { ResourceType } from '../../common/entities/resource.entity';
import { ResourceStorageService } from '../academic/resource-storage.service';
import { FeedbackAttachmentStorageService } from './feedback-attachment-storage.service';

const id = '11111111-1111-4111-8111-111111111111';
describe('Private feedback attachment encryption', () => {
  let root: string,
    storage: FeedbackAttachmentStorageService,
    config: ConfigService,
    inspector: ResourceStorageService;
  const buffer = Buffer.from('%PDF-1.7\nprivate support evidence');
  const file = () => ({
    originalname: '../../evidence.pdf',
    mimetype: 'application/pdf',
    size: buffer.length,
    buffer,
  });
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'mdp-private-file-'));
    config = new ConfigService({
      FILE_UPLOAD_PATH: root,
      MAX_FILE_SIZE: 1024,
      EMAIL_OUTBOX_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    });
    inspector = new ResourceStorageService(config);
    await inspector.onModuleInit();
    storage = new FeedbackAttachmentStorageService(config, inspector);
    await storage.onModuleInit();
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  it('stores ciphertext under a server-generated key and streams authenticated original bytes', async () => {
    const saved = await storage.storeEncryptedAttachment(
      id,
      ResourceType.PDF,
      file(),
    );
    const bytes = await readFile(join(root, 'feedback', saved.storageKey));
    expect(bytes.includes(buffer)).toBe(false);
    expect(saved.size).toBe(buffer.length);
    const chunks: Buffer[] = [];
    for await (const chunk of await storage.open(saved.storageKey))
      chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks)).toEqual(buffer);
    if (process.platform !== 'win32')
      expect(
        (await stat(join(root, 'feedback', saved.storageKey))).mode & 0o777,
      ).toBe(0o600);
    await storage.remove(saved.storageKey);
    expect(await readdir(join(root, 'feedback'))).toHaveLength(0);
  });
  it('rejects tampered files, wrong keys and ciphertext copied to another attachment identity', async () => {
    const saved = await storage.storeEncryptedAttachment(
        id,
        ResourceType.PDF,
        file(),
      ),
      path = join(root, 'feedback', saved.storageKey);
    const bytes = await readFile(path),
      altered = Buffer.from(bytes);
    altered[altered.length - 1] ^= 1;
    await writeFile(path, altered);
    await expect(storage.open(saved.storageKey)).rejects.toThrow(
      'Attachment unavailable',
    );
    await writeFile(path, bytes);
    const wrong = new FeedbackAttachmentStorageService(
      new ConfigService({
        FILE_UPLOAD_PATH: root,
        EMAIL_OUTBOX_ENCRYPTION_KEY: Buffer.alloc(32, 8).toString('base64'),
      }),
      inspector,
    );
    await expect(wrong.open(saved.storageKey)).rejects.toThrow(
      'Attachment unavailable',
    );
    const other = '22222222-2222-4222-8222-222222222222.pdf';
    await writeFile(join(root, 'feedback', other), bytes);
    await expect(storage.open(other)).rejects.toThrow('Attachment unavailable');
    await expect(storage.open('../evidence.pdf')).rejects.toThrow(
      'Attachment not found',
    );
  });
  it('refuses an attachment replaced by a symbolic link', async () => {
    if (process.platform === 'win32') return;
    const saved = await storage.storeEncryptedAttachment(
      id,
      ResourceType.PDF,
      file(),
    );
    const path = join(root, 'feedback', saved.storageKey),
      copy = join(root, 'copied-envelope');
    await writeFile(copy, await readFile(path));
    await rm(path);
    await symlink(copy, path);
    await expect(storage.open(saved.storageKey)).rejects.toThrow(
      'Attachment unavailable',
    );
  });

  it('rejects invalid bytes and MIME metadata before writing any file', async () => {
    await expect(
      storage.storeEncryptedAttachment(id, ResourceType.PDF, {
        ...file(),
        buffer: Buffer.from('executable'),
        size: 10,
      }),
    ).rejects.toThrow('not a valid PDF');
    await expect(
      storage.storeEncryptedAttachment(id, ResourceType.PDF, {
        ...file(),
        mimetype: ['application/pdf'] as unknown as string,
      }),
    ).rejects.toThrow('Invalid file data');
    expect(await readdir(join(root, 'feedback'))).toHaveLength(0);
  });
});
