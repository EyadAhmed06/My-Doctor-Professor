import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'crypto';
import { constants } from 'fs';
import { mkdir, open, unlink, writeFile } from 'fs/promises';
import { resolve } from 'path';
import { Readable } from 'stream';
import { ResourceType } from '../../common/entities/resource.entity';
import {
  ResourceStorageService,
  UploadedResourceFile,
} from '../academic/resource-storage.service';

const MAGIC = Buffer.from('MDP-FEEDBACK-1\0');
const MAX_BYTES = 10 * 1024 * 1024;

/** Private case files are never persisted as executable/plain uploaded bytes. */
@Injectable()
export class FeedbackAttachmentStorageService implements OnModuleInit {
  private readonly root: string;
  private readonly encryptionKey: Buffer;
  constructor(
    config: ConfigService,
    private readonly inspector: ResourceStorageService,
  ) {
    this.root = resolve(
      config.get<string>('FILE_UPLOAD_PATH', './uploads'),
      'feedback',
    );
    const master = Buffer.from(
      config.getOrThrow<string>('EMAIL_OUTBOX_ENCRYPTION_KEY'),
      'base64',
    );
    if (master.length !== 32)
      throw new Error('The attachment encryption master must contain 32 bytes');
    // Separate keys for separate purposes, without storing a key beside uploaded files.
    this.encryptionKey = Buffer.from(
      hkdfSync(
        'sha256',
        master,
        'mdp-feedback-attachments-v1',
        'aes-256-gcm-content-key',
        32,
      ),
    );
  }
  async onModuleInit() {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
  }
  private path(key: string) {
    if (
      typeof key !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|png|jpg|webp|mp4|webm)$/.test(
        key,
      )
    )
      throw new NotFoundException('Attachment not found');
    return resolve(this.root, key);
  }
  async storeEncryptedAttachment(
    id: string,
    type: ResourceType,
    file: UploadedResourceFile,
  ) {
    const inspected = this.inspector.inspect(type, file);
    if (inspected.size > MAX_BYTES)
      throw new NotFoundException('Attachment exceeds the size limit');
    const storageKey = `${id}${inspected.extension}`,
      destination = this.path(storageKey);
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    cipher.setAAD(Buffer.from(storageKey));
    const encrypted = Buffer.concat([
      cipher.update(file.buffer),
      cipher.final(),
    ]);
    const envelope = Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]);
    await writeFile(destination, envelope, { flag: 'wx', mode: 0o600 });
    return {
      storageKey,
      originalFilename: inspected.originalFilename,
      mimeType: inspected.mimeType,
      size: inspected.size,
      checksum: inspected.checksum,
    };
  }
  async open(key: string) {
    const path = this.path(key);
    try {
      // Open once, refuse symlinks where supported, then inspect/read that exact file.
      const handle = await open(
        path,
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      try {
        const info = await handle.stat();
        if (
          !info.isFile() ||
          info.size > MAX_BYTES + MAGIC.length + 28 ||
          info.size <= MAGIC.length + 28
        )
          throw new Error('Invalid envelope');
        const envelope = Buffer.alloc(info.size);
        let read = 0;
        while (read < envelope.length) {
          const next = await handle.read(
            envelope,
            read,
            envelope.length - read,
            read,
          );
          if (!next.bytesRead) throw new Error('Truncated envelope');
          read += next.bytesRead;
        }
        // Bound memory even if another process changes the file while it is open.
        if ((await handle.read(Buffer.alloc(1), 0, 1, read)).bytesRead)
          throw new Error('Envelope changed');
        const offset = MAGIC.length;
        if (!envelope.subarray(0, offset).equals(MAGIC))
          throw new Error('Invalid envelope');
        const decipher = createDecipheriv(
          'aes-256-gcm',
          this.encryptionKey,
          envelope.subarray(offset, offset + 12),
        );
        decipher.setAAD(Buffer.from(key));
        decipher.setAuthTag(envelope.subarray(offset + 12, offset + 28));
        const plaintext = Buffer.concat([
          decipher.update(envelope.subarray(offset + 28)),
          decipher.final(),
        ]);
        return Readable.from([plaintext]);
      } finally {
        await handle.close();
      }
    } catch {
      throw new NotFoundException('Attachment unavailable');
    }
  }
  async remove(key: string) {
    try {
      await unlink(this.path(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
