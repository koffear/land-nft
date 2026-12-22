import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from './env.js';
import { ENV } from './tokens.js';

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

function seal(key: Buffer, plaintext: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

function open(key: Buffer, sealed: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, IV_BYTES));
  decipher.setAuthTag(sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(sealed.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
}

/** AES-256-GCM for personal data columns and documents; one master key, separate derived keys per use. */
@Injectable()
export class VaultService {
  private readonly dataKey: Buffer;
  private readonly wrapKey: Buffer;
  private readonly hmacKey: Buffer;

  constructor(@Inject(ENV) env: ApiEnv) {
    const master = Buffer.from(env.API_MASTER_KEY, 'hex');
    const derive = (purpose: string) =>
      Buffer.from(hkdfSync('sha256', master, '', `land-nft:${purpose}`, KEY_BYTES));
    this.dataKey = derive('personal-data');
    this.wrapKey = derive('document-key-wrap');
    this.hmacKey = derive('lookup-hmac');
  }

  sealText(text: string): Buffer {
    return seal(this.dataKey, Buffer.from(text, 'utf8'));
  }

  openText(sealed: Buffer): string {
    return open(this.dataKey, sealed).toString('utf8');
  }

  /** Lookup value for an identifier stored only encrypted (id number, certificate serial). */
  fingerprint(value: string): Buffer {
    return createHmac('sha256', this.hmacKey).update(value).digest();
  }

  /** Per-file key, returned wrapped with the master key; erasing the wrapped key erases the file. */
  sealDocument(content: Buffer): { ciphertext: Buffer; wrappedKey: string } {
    const fileKey = randomBytes(KEY_BYTES);
    return {
      ciphertext: seal(fileKey, content),
      wrappedKey: seal(this.wrapKey, fileKey).toString('base64'),
    };
  }

  openDocument(ciphertext: Buffer, wrappedKey: string): Buffer {
    return open(open(this.wrapKey, Buffer.from(wrappedKey, 'base64')), ciphertext);
  }
}
