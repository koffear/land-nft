import type { TxRequest } from '@land/chain';
import { type ApiClient, eventually, signAndIndex, upload } from '@land/devstack';
import { signer, stack, staff } from './actors.js';

export interface DealView {
  state: string;
  money: {
    heldInEscrow: string;
    bankLocks: { status: string }[];
    payouts: { beneficiary: string; amount: string; status: string }[];
  };
  nextSteps: { action: string }[];
  registration: { id: string } | null;
}

export const tx = (client: ApiClient, reply: Promise<{ txRequest: TxRequest }>) =>
  reply.then((body) => signAndIndex(client, signer, body));

/** The two-officer issue of a parcel record from the land information system. */
export async function mint(landCode: string, holder: ApiClient): Promise<string> {
  const officer = staff('land-officer');
  const basis = await upload(officer, 'LEGAL_BASIS', `căn cứ cấp bản ghi ${landCode}`);
  const { id } = await officer.ok<{ id: string }>('POST /change-requests', {
    body: { kind: 'MINT', landCode, legalBasisDocId: basis },
  });
  await tx(officer, officer.ok('POST /change-requests/:id/submit-tx', { params: { id } }));
  const approver = staff('land-approver');
  await tx(
    approver,
    approver.ok('POST /change-requests/:id/decision-tx', {
      params: { id },
      body: { decision: 'APPROVE' },
    }),
  );
  const mine = await holder.ok<{ id: string; landCode: string }[]>('GET /parcels/mine');
  const parcel = mine.find((item) => item.landCode === landCode);
  if (!parcel) throw new Error(`Chưa thấy ${landCode} trong tài sản của người đứng tên`);
  return parcel.id;
}

export class Deal {
  constructor(
    readonly id: string,
    readonly price: bigint,
    readonly deposit: bigint,
  ) {}

  static async open(
    seller: ApiClient,
    buyerWallet: string,
    parcelId: string,
    price: bigint,
    deposit: bigint,
  ): Promise<Deal> {
    const terms = await upload(seller, 'DEAL_TERMS', `thỏa thuận ${parcelId}`);
    const { id } = await seller.ok<{ id: string }>('POST /deals', {
      body: {
        parcelId,
        buyerWallet,
        price: price.toString(),
        deposit: deposit.toString(),
        fundByDays: 7,
        notarizeByDays: 30,
        termsDocId: terms,
      },
    });
    const deal = new Deal(id, price, deposit);
    await deal.act(seller, { action: 'CREATE' });
    return deal;
  }

  view(client: ApiClient): Promise<DealView> {
    return client.ok<DealView>('GET /deals/:id', { params: { id: this.id } });
  }

  act(client: ApiClient, body: Record<string, unknown>) {
    return tx(
      client,
      client.ok<{ txRequest: TxRequest }>('POST /deals/:id/tx-requests', {
        params: { id: this.id },
        body,
      }),
    );
  }

  async lock(client: ApiClient, purpose: string, amount: bigint): Promise<void> {
    await client.ok('POST /deals/:id/lock-instructions', {
      params: { id: this.id },
      body: { purpose, amount: amount.toString(), bankOrgId: stack.world.organizations.escrowBank },
    });
    await eventually(
      () => this.view(client),
      (view) => view.money.bankLocks.every((item) => item.status === 'LOCKED'),
      'phong tỏa',
    );
    await this.act(client, { action: 'APPROVE_FUNDS', amount: amount.toString() });
  }

  /** Buyer locks and pays the price plus `extra` (their fee), then deposit and balance. */
  async fund(buyer: ApiClient, extra = 0n, acknowledge?: true): Promise<void> {
    await this.lock(buyer, 'BALANCE', this.price + extra);
    await this.act(buyer, {
      action: 'PLACE_DEPOSIT',
      ...(acknowledge && { warningsAcknowledged: true }),
    });
    await this.act(buyer, { action: 'FUND_BALANCE' });
  }

  async notarize(): Promise<void> {
    const notary = staff('notary');
    const contract = await upload(notary, 'NOTARIZED_CONTRACT', `hợp đồng ${this.id}`);
    await tx(
      notary,
      notary.ok('POST /deals/:id/notarization', {
        params: { id: this.id },
        body: { notarialNo: `CC-${this.id.slice(0, 8)}`, form: 'E_DIRECT', documentId: contract },
      }),
    );
  }

  /** Tax notice issued, then each side pays what the notice says. */
  async payTaxes(seller: ApiClient, buyer: ApiClient): Promise<void> {
    const taxOfficer = staff('tax-officer');
    await taxOfficer.ok('POST /deals/:id/tax-notices', {
      params: { id: this.id },
      body: { action: 'DECLARE' },
    });
    const notices = await eventually(
      () =>
        taxOfficer.ok<{ taxNotices: { payerRole: string; amount: string }[] }>('GET /deals/:id', {
          params: { id: this.id },
        }),
      (view) => view.taxNotices.length === 2,
      'thông báo thuế',
    );
    await tx(
      taxOfficer,
      taxOfficer.ok('POST /deals/:id/tax-notices', {
        params: { id: this.id },
        body: { action: 'ATTEST' },
      }),
    );
    const sellerTax = BigInt(
      notices.taxNotices.find((notice) => notice.payerRole === 'SELLER')?.amount ?? '0',
    );
    await this.lock(seller, 'SELLER_TAX', sellerTax);
    await this.act(seller, { action: 'PAY_OBLIGATION' });
    await this.act(buyer, { action: 'PAY_OBLIGATION' });
  }

  async submitRegistration(): Promise<string> {
    const officer = staff('land-officer');
    const reply = await officer.ok<{ id: string; txRequest: TxRequest }>(
      'POST /deals/:id/registration',
      {
        params: { id: this.id },
        body: {
          dossierNo: `HS-${this.id.slice(0, 8)}`,
          certificate: {
            serial: `GCN-${this.id.slice(0, 8)}`,
            registryNo: `VS-${this.id.slice(0, 8)}`,
            issuedOn: '2026-12-22',
          },
        },
      },
    );
    await signAndIndex(officer, signer, reply);
    return reply.id;
  }

  /** Waits for the bank to confirm every payout the indexer created after the money left escrow. */
  settledPayouts(client: ApiClient, count: number) {
    return eventually(
      () => this.view(client),
      (view) =>
        view.money.payouts.length === count &&
        view.money.payouts.every((payout) => payout.status === 'CONFIRMED'),
      'chi trả',
    ).then((view) =>
      view.money.payouts.map((payout) => [payout.beneficiary, payout.amount]).sort(),
    );
  }
}
