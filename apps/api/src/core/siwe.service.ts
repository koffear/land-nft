import { createHash } from 'node:crypto';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { type Address, type Hex, getAddress } from 'viem';
import {
  createSiweMessage,
  generateSiweNonce,
  parseSiweMessage,
  validateSiweMessage,
} from 'viem/siwe';
import { ChainService } from './chain.service.js';
import type { ApiEnv } from './env.js';
import { DATABASE, type Database, ENV } from './tokens.js';

/** A wallet proof is valid for a few minutes and only once (prompt 9.2). */
const NONCE_TTL_MS = 10 * 60 * 1000;
const STATEMENT =
  'Gắn ví này với tài khoản Land NFT. Bản mô phỏng học thuật. Không có giá trị pháp lý.';

const hashNonce = (nonce: string) => createHash('sha256').update(nonce).digest();

/** EIP-4361 sign-in messages bound to the web's domain and the chain id. */
@Injectable()
export class SiweService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  async issue(address: Address): Promise<string> {
    const nonce = generateSiweNonce();
    const issuedAt = new Date();
    const expirationTime = new Date(issuedAt.getTime() + NONCE_TTL_MS);
    await this.db
      .insertInto('auth_nonces')
      .values({
        nonce_hash: hashNonce(nonce),
        address: address.toLowerCase(),
        expires_at: expirationTime,
      })
      .execute();
    return createSiweMessage({
      domain: new URL(this.env.WEB_ORIGIN).host,
      address: getAddress(address),
      statement: STATEMENT,
      uri: this.env.WEB_ORIGIN,
      version: '1',
      chainId: this.chain.deployment.chainId,
      nonce,
      issuedAt,
      expirationTime,
    });
  }

  /** Returns the proven address; the nonce is consumed even when the signature is wrong. */
  async verify(message: string, signature: Hex): Promise<Address> {
    const fields = parseSiweMessage(message);
    const valid = validateSiweMessage({
      message: fields,
      domain: new URL(this.env.WEB_ORIGIN).host,
      chainId: this.chain.deployment.chainId,
    });
    if (!valid || !fields.nonce || !fields.address)
      throw new DomainError(
        'INVALID_INPUT',
        'Thông điệp ký không đúng tên miền, mạng hoặc đã hết hạn',
      );
    const used = await this.db
      .updateTable('auth_nonces')
      .set({ used_at: new Date() })
      .where('nonce_hash', '=', hashNonce(fields.nonce))
      .where('address', '=', fields.address.toLowerCase())
      .where('used_at', 'is', null)
      .where('expires_at', '>', new Date())
      .executeTakeFirst();
    if (used.numUpdatedRows === 0n)
      throw new DomainError(
        'INVALID_INPUT',
        'Mã dùng một lần không hợp lệ, đã dùng hoặc đã hết hạn',
      );
    const signed = await this.chain.client.verifySiweMessage({
      message,
      signature,
      domain: new URL(this.env.WEB_ORIGIN).host,
    });
    if (!signed) throw new DomainError('INVALID_INPUT', 'Chữ ký ví không khớp');
    return getAddress(fields.address);
  }
}
