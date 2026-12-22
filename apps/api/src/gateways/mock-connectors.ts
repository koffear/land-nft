import { verifyGatewayRequest } from '@land/chain';
import { DomainError } from '@land/domain';
import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { ApiEnv } from '../core/env.js';
import { ENV } from '../core/tokens.js';
import { GatewayClient } from './gateway-client.js';
import type {
  BankGateway,
  BankOrderView,
  IdentityProvider,
  LandInformationSystem,
  LisParcel,
  TaxAuthority,
  TaxDeclaration,
  VerifiedPerson,
} from './ports.js';

const hex = z.custom<`0x${string}`>(
  (value) => typeof value === 'string' && /^0x[0-9a-fA-F]*$/.test(value),
);
const tokenReply = z.object({
  assertion: z.string(),
  'x-gateway-timestamp': z.string(),
  'x-gateway-signature': z.string(),
});
const assertionSchema = z.object({
  providerTxnId: z.string(),
  assuranceLevel: z.number().int(),
  verifiedAt: z.string(),
  person: z.object({
    idNumber: z.string(),
    fullName: z.string(),
    dateOfBirth: z.string(),
    address: z.string(),
  }),
});
const orderView = z.object({
  orderId: z.string(),
  status: z.enum(['ACCEPTED', 'CONFIRMED', 'FAILED']),
  txHash: hex.nullable(),
  reason: z.string().nullable(),
});
const lisParcel = z.object({
  landCode: z.string(),
  provinceCode: z.string(),
  communeCode: z.string(),
  mapSheetNo: z.string(),
  parcelNo: z.string(),
  areaM2: z.string(),
  landUseCode: z.string(),
  termEnd: z.string().nullable(),
  holding: z.object({ form: z.enum(['SOLE', 'JOINT']), holderIdNumbers: z.array(z.string()) }),
  certificate: z.object({ serial: z.string(), registryNo: z.string(), issuedOn: z.string() }),
});

@Injectable()
export class MockIdentityProvider implements IdentityProvider {
  constructor(
    @Inject(GatewayClient) private readonly gateway: GatewayClient,
    @Inject(ENV) private readonly env: ApiEnv,
  ) {}

  authorizeUrl(redirectUri: string, state: string): string {
    const url = new URL('/vneid/authorize', this.gateway.baseUrl);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    return url.toString();
  }

  async exchange(code: string): Promise<VerifiedPerson> {
    const reply = await this.gateway.call('POST', '/vneid/token', tokenReply, { code });
    const signed = verifyGatewayRequest(this.env.GATEWAY_HMAC_SECRET, {
      method: 'VNEID',
      path: '/vneid/token',
      body: reply.assertion,
      timestamp: reply['x-gateway-timestamp'],
      signature: reply['x-gateway-signature'],
    });
    if (!signed)
      throw new DomainError('UNAUTHENTICATED', 'Kết quả định danh không có chữ ký hợp lệ');
    const { person, ...rest } = assertionSchema.parse(JSON.parse(reply.assertion));
    return { ...rest, ...person, evidence: reply.assertion };
  }
}

@Injectable()
export class MockBankGateway implements BankGateway {
  constructor(@Inject(GatewayClient) private readonly gateway: GatewayClient) {}

  order(order: Parameters<BankGateway['order']>[0]): Promise<BankOrderView> {
    return this.gateway.call('POST', '/bank/orders', orderView, {
      ...order,
      amount: order.amount.toString(),
    });
  }
}

@Injectable()
export class MockLandInformationSystem implements LandInformationSystem {
  constructor(@Inject(GatewayClient) private readonly gateway: GatewayClient) {}

  parcel(landCode: string): Promise<LisParcel> {
    return this.gateway.call('GET', `/lis/parcels/${encodeURIComponent(landCode)}`, lisParcel);
  }

  register(entry: Parameters<LandInformationSystem['register']>[0]) {
    return this.gateway.call(
      'POST',
      '/lis/registrations',
      z.object({ cadastralEntryNo: z.string(), registeredAt: z.string() }),
      entry,
    );
  }
}

@Injectable()
export class MockTaxAuthority implements TaxAuthority {
  constructor(@Inject(GatewayClient) private readonly gateway: GatewayClient) {}

  declare(declaration: TaxDeclaration) {
    return this.gateway.call('POST', '/tax/declarations', z.object({ noticeNo: z.string() }), {
      ...declaration,
      price: declaration.price.toString(),
    });
  }
}
