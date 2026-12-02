import { generateKeyPairSync, randomBytes, sign, webcrypto } from 'crypto';
import { randomUUID } from 'crypto';
import { UsersService } from './users.service';
import { ForbiddenException } from '@nestjs/common';
import { UserRole } from './entities/user.entity';

function buildService() {
  return new UsersService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
}

function registrationMessage(deviceId: string, publicKeyJwk: Record<string, any>): ArrayBuffer {
  const encoded = new TextEncoder().encode([
    'MDP_DEVICE_BINDING_V1',
    deviceId,
    publicKeyJwk.kty,
    publicKeyJwk.crv,
    publicKeyJwk.x,
    publicKeyJwk.y,
  ].join('\n'));
  const buffer = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buffer).set(encoded);
  return buffer;
}

describe('Trusted student device cryptography', () => {
  it('denies a third browser key and records a pending device request', async () => {
    const first = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const second = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const firstKey = await webcrypto.subtle.exportKey('jwk', first.publicKey);
    const secondKey = await webcrypto.subtle.exportKey('jwk', second.publicKey);
    const firstId = randomUUID();
    const secondId = randomUUID();
    const secondSignature = Buffer.from(await webcrypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, second.privateKey,
      registrationMessage(secondId, secondKey),
    )).toString('base64url');
    const statements: string[] = [];
    const db = {
      query: jest.fn(async (sql: string) => {
        statements.push(sql);
        if (sql.includes('FROM trusted_devices')) return [{ id: randomUUID(), client_device_id: firstId, public_key_jwk: firstKey }, { id: randomUUID(), client_device_id: randomUUID(), public_key_jwk: firstKey }];
        if (sql.includes('FROM device_access_requests')) return [];
        if (sql.includes('INSERT INTO device_access_requests')) return [{ id: randomUUID() }];
        return [];
      }),
      transaction: jest.fn(async (callback: (manager: { query: (sql: string) => Promise<unknown> }) => Promise<unknown>) => callback(db)),
    };
    const service = new UsersService({} as never, {} as never, {} as never, {} as never, {} as never, db as never);
    const user = { id: randomUUID(), email: 'student@example.test', role: UserRole.STUDENT } as never;
    await expect(service.authorizeStudentDevice(user, {
      clientDeviceId: secondId, publicKeyJwk: secondKey,
      registrationSignature: secondSignature,
    }, '192.0.2.10', 'Phone browser')).rejects.toMatchObject({
      constructor: ForbiddenException,
      response: expect.objectContaining({ error: 'DEVICE_NOT_AUTHORIZED' }),
    });
    expect(statements.some((sql) => sql.includes('INSERT INTO device_access_requests'))).toBe(true);
    expect(statements.some((sql) => sql.includes('UPDATE trusted_devices SET status='))).toBe(false);
  });

  it.each([0, 1])('automatically enrolls a signed browser with %i existing devices', async (count) => {
    const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const key = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
    const deviceId = randomUUID();
    const signature = Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, registrationMessage(deviceId, key))).toString('base64url');
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM trusted_devices')) return Array.from({length: count}, () => ({id: randomUUID(), client_device_id: randomUUID(), public_key_jwk: key}));
      if (sql.includes('INSERT INTO trusted_devices')) return [{id: 'enrolled'}];
      return [];
    });
    const db = {query, transaction: async callback => callback({query})};
    const service = new UsersService({} as never, {} as never, {} as never, {} as never, {} as never, db as never);
    const user = {id: randomUUID(), email: 'student@example.test', role: UserRole.STUDENT} as never;
    await expect(service.authorizeStudentDevice(user, {clientDeviceId: deviceId, publicKeyJwk: key, registrationSignature: signature})).resolves.toBe('enrolled');
    expect(query.mock.calls.some(([sql]) => sql.includes('FOR UPDATE'))).toBe(true);
    query.mockClear();
    await expect(service.authorizeStudentDevice(user, {clientDeviceId: deviceId, publicKeyJwk: key})).rejects.toThrow('possession proof failed');
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO'))).toBe(false);
  });

  it('rechecks the last automatic slot under lock and requests review when another browser wins', async () => {
    const pair = await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
    const key = await webcrypto.subtle.exportKey('jwk',pair.publicKey);
    const clientId = randomUUID();
    const signature = Buffer.from(await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,registrationMessage(clientId,key))).toString('base64url');
    let reads=0;
    const devices=[{id:'first',client_device_id:'first-client',public_key_jwk:key},{id:'winner',client_device_id:'winning-client',public_key_jwk:key}];
    const query=jest.fn(async (sql:string) => {
      if(sql.includes('FROM trusted_devices')) return ++reads===1 ? devices.slice(0,1) : devices;
      if(sql.includes('INSERT INTO device_access_requests')) return [{id:'pending'}];
      return [];
    });
    const db={query,transaction:async callback=>callback({query})};
    const service=new UsersService({} as never,{} as never,{} as never,{} as never,{} as never,db as never);
    await expect(service.authorizeStudentDevice({id:'user',email:'student@example.test',role:UserRole.STUDENT} as never,{clientDeviceId:clientId,publicKeyJwk:key,registrationSignature:signature})).rejects.toBeInstanceOf(ForbiddenException);
    expect(query.mock.calls.some(([sql])=>sql.includes('INSERT INTO trusted_devices'))).toBe(false);
    expect(query.mock.calls.some(([sql])=>sql.includes('INSERT INTO device_access_requests'))).toBe(true);
  });

  it('verifies a P-256 device signature over the issued challenge bytes', () => {
    const service = buildService();
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const publicKeyJwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    const challenge = randomBytes(32).toString('base64url');
    const signature = sign(
      'sha256',
      Buffer.from(challenge, 'base64url'),
      { key: privateKey, dsaEncoding: 'ieee-p1363' },
    ).toString('base64url');

    expect((service as any).verifyDeviceSignature(publicKeyJwk, challenge, signature)).toBe(true);
  });

  it('verifies signatures produced by the WebCrypto API used by browsers', async () => {
    const service = buildService();
    const pair = await webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify'],
    );
    const publicKeyJwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
    const challenge = randomBytes(32).toString('base64url');
    const challengeBytes = new Uint8Array(Buffer.from(challenge, 'base64url'));
    const signature = Buffer.from(await webcrypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      challengeBytes,
    )).toString('base64url');

    expect((service as any).verifyDeviceSignature(
      publicKeyJwk as Record<string, unknown>,
      challenge,
      signature,
    )).toBe(true);
  });

  it('verifies browser registration proof before a device can be requested or enrolled', async () => {
    const service = buildService();
    const pair = await webcrypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify'],
    );
    const publicKeyJwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
    const deviceId = randomUUID();
    const signature = Buffer.from(await webcrypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      registrationMessage(deviceId, publicKeyJwk),
    )).toString('base64url');

    expect((service as any).verifyDeviceRegistrationSignature(
      publicKeyJwk as Record<string, unknown>,
      deviceId,
      signature,
    )).toBe(true);

    expect((service as any).verifyDeviceRegistrationSignature(
      publicKeyJwk as Record<string, unknown>,
      randomUUID(),
      signature,
    )).toBe(false);
  });

  it('rejects a signature when the challenge is changed', () => {
    const service = buildService();
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const publicKeyJwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
    const challenge = randomBytes(32).toString('base64url');
    const signature = sign(
      'sha256',
      Buffer.from(challenge, 'base64url'),
      { key: privateKey, dsaEncoding: 'ieee-p1363' },
    ).toString('base64url');
    const differentChallenge = randomBytes(32).toString('base64url');

    expect((service as any).verifyDeviceSignature(publicKeyJwk, differentChallenge, signature)).toBe(false);
  });

  it('rejects a JWK that contains private-key material', () => {
    const service = buildService();
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const privateJwk = privateKey.export({ format: 'jwk' }) as Record<string, unknown>;

    expect(() => (service as any).normalizePublicKeyJwk(privateJwk)).toThrow('Invalid device public key');
  });
});
