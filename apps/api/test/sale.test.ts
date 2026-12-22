import type { TxRequest } from '@land/chain';
import { beforeAll, describe, expect, it } from 'vitest';
import { type ApiClient, eventually, signAndIndex, upload } from '@land/devstack';
import { anonymous, citizen, signer, stack, staff } from './support/actors.js';

const PRICE = 3_000_000_000n;
const DEPOSIT = 300_000_000n;
const SELLER_TAX = 60_000_000n;
const BUYER_FEE = 15_000_000n;
const LAND_CODE = 'DEMO-0001';

interface DealView {
  state: string;
  money: {
    bankLocks: { status: string }[];
    payouts: { beneficiary: string; amount: string; status: string }[];
  };
  taxNotices: { obligation: string; amount: string; estimate: string; paidAt: string | null }[];
  nextSteps: { action: string }[];
  registration: { id: string } | null;
}

let seller: Awaited<ReturnType<typeof citizen>>;
let buyer: Awaited<ReturnType<typeof citizen>>;
let outsider: Awaited<ReturnType<typeof citizen>>;
const officer = staff('land-officer');
const approver = staff('land-approver');
const notary = staff('notary');
const taxOfficer = staff('tax-officer');
let parcelId = '';
let dealId = '';

const tx = (client: ApiClient, reply: Promise<{ txRequest: TxRequest }>) =>
  reply.then((body) => signAndIndex(client, signer, body));
const deal = (client: ApiClient) =>
  client.ok<DealView>('GET /deals/:id', { params: { id: dealId } });
const action = (client: ApiClient, body: Record<string, unknown>) =>
  tx(
    client,
    client.ok<{ txRequest: TxRequest }>('POST /deals/:id/tx-requests', {
      params: { id: dealId },
      body,
    }),
  );
/** The bank the person picks from the list the web shows; the demo has one escrow bank and one lender. */
const escrowBank = async (client: ApiClient) => {
  const banks = await client.ok<{ id: string; name: string }[]>('GET /banks');
  const bank = banks.find((item) => item.id === stack.world.organizations.escrowBank);
  if (!bank) throw new Error('Danh sách ngân hàng thiếu ngân hàng ký quỹ');
  return bank.id;
};
const lock = async (client: ApiClient, purpose: string, amount: bigint) => {
  await client.ok('POST /deals/:id/lock-instructions', {
    params: { id: dealId },
    body: { purpose, amount: amount.toString(), bankOrgId: await escrowBank(client) },
  });
  await eventually(
    () => deal(client),
    (view) => view.money.bankLocks.every((item) => item.status === 'LOCKED'),
    'phong tỏa',
  );
};

beforeAll(async () => {
  [seller, buyer, outsider] = [
    await citizen('seller'),
    await citizen('buyer'),
    await citizen('heir'),
  ];
});

describe('cấp bản ghi', () => {
  it('needs a proposer and a different approver', async () => {
    const basis = await upload(officer, 'LEGAL_BASIS', 'căn cứ cấp bản ghi DEMO-0001');
    const { id } = await officer.ok<{ id: string }>('POST /change-requests', {
      body: { kind: 'MINT', landCode: LAND_CODE, legalBasisDocId: basis },
    });
    await tx(officer, officer.ok('POST /change-requests/:id/submit-tx', { params: { id } }));
    const self = await officer.call('POST /change-requests/:id/decision-tx', {
      params: { id },
      body: { decision: 'APPROVE' },
    });
    expect(self.status).toBe(403);
    expect(self.body.code).toBe('SAME_PERSON');
    await tx(
      approver,
      approver.ok('POST /change-requests/:id/decision-tx', {
        params: { id },
        body: { decision: 'APPROVE' },
      }),
    );
    const listed = await approver.ok<{ id: string; status: string }[]>('GET /change-requests');
    expect(listed.find((item) => item.id === id)?.status).toBe('ONCHAIN_CONFIRMED');
    const mine =
      await seller.client.ok<{ id: string; landCode: string; representative: boolean }[]>(
        'GET /parcels/mine',
      );
    const parcel = mine.find((item) => item.landCode === LAND_CODE);
    expect(parcel).toMatchObject({ representative: true });
    parcelId = parcel?.id ?? '';
  });
});

describe('tra cứu công khai', () => {
  it('shows the record without names, wallets, prices or restriction kinds', async () => {
    const reply = await anonymous().ok('GET /public/parcels/:code', {
      params: { code: LAND_CODE },
    });
    const text = JSON.stringify(reply);
    expect(text).not.toContain('Mẫu');
    expect(text).not.toContain(seller.wallet.toLowerCase().slice(2));
    expect(reply).toMatchObject({ landCode: LAND_CODE, transferBlocked: false, warnings: [] });
    const page = await anonymous().ok<{ items: { landCode: string }[] }>('GET /public/parcels', {
      query: { q: 'DEMO-000' },
    });
    expect(page.items.map((item) => item.landCode)).toContain(LAND_CODE);
  });

  it('matches LandRegistry when checked against the chain', async () => {
    const verify = await anonymous().ok('GET /public/parcels/:code/verify', {
      params: { code: LAND_CODE },
    });
    expect(verify).toMatchObject({
      onChain: true,
      recordHashMatches: true,
      transferBlockedMatches: true,
    });
  });

  it('answers 404 for a parcel that does not exist', async () => {
    expect(
      (await anonymous().call('GET /public/parcels/:code', { params: { code: 'KHONG-CO' } }))
        .status,
    ).toBe(404);
  });
});

describe('mua bán qua ký quỹ', () => {
  it('creates a deal only for an eligible buyer and hides it from outsiders', async () => {
    const check = await seller.client.ok<{ eligible: boolean }>('POST /deals/eligibility-check', {
      body: { parcelId, buyerWallet: buyer.wallet, price: PRICE.toString() },
    });
    expect(check.eligible).toBe(true);
    const terms = await upload(seller.client, 'DEAL_TERMS', 'thỏa thuận đặt cọc DEMO-0001');
    ({ id: dealId } = await seller.client.ok<{ id: string }>('POST /deals', {
      body: {
        parcelId,
        buyerWallet: buyer.wallet,
        price: PRICE.toString(),
        deposit: DEPOSIT.toString(),
        fundByDays: 7,
        notarizeByDays: 30,
        termsDocId: terms,
      },
    }));
    expect((await outsider.client.call('GET /deals/:id', { params: { id: dealId } })).status).toBe(
      404,
    );
    expect(
      (await outsider.client.call('GET /documents/:id', { params: { id: terms } })).status,
    ).toBe(404);
    expect(
      (await buyer.client.ok<{ id: string }>('GET /documents/:id', { params: { id: terms } })).id,
    ).toBe(terms);
    const list = await buyer.client.ok<{ items: { id: string }[] }>('GET /deals');
    expect(list.items.map((item) => item.id)).toContain(dealId);
  });

  it('moves the money into escrow step by step', async () => {
    await action(seller.client, { action: 'CREATE' });
    expect((await deal(buyer.client)).state).toBe('CREATED');
    const wrongSide = await seller.client.call('POST /deals/:id/tx-requests', {
      params: { id: dealId },
      body: { action: 'PLACE_DEPOSIT' },
    });
    expect(wrongSide.status).toBe(403);
    await lock(buyer.client, 'BALANCE', PRICE);
    await action(buyer.client, { action: 'APPROVE_FUNDS', amount: PRICE.toString() });
    await action(buyer.client, { action: 'PLACE_DEPOSIT' });
    await action(buyer.client, { action: 'FUND_BALANCE' });
    expect((await deal(seller.client)).state).toBe('FUNDED');
  });

  it('records the notarized contract and the tax notice amounts', async () => {
    const contract = await upload(notary, 'NOTARIZED_CONTRACT', 'hợp đồng công chứng DEMO-0001');
    await tx(
      notary,
      notary.ok('POST /deals/:id/notarization', {
        params: { id: dealId },
        body: { notarialNo: 'DEMO-CC-0001', form: 'PAPER', documentId: contract },
      }),
    );
    const declared = await taxOfficer.ok<{
      estimate: { sellerTax: string; buyerFee: string; isEstimate: boolean };
    }>('POST /deals/:id/tax-notices', { params: { id: dealId }, body: { action: 'DECLARE' } });
    expect(declared.estimate).toEqual({
      sellerTax: SELLER_TAX.toString(),
      buyerFee: BUYER_FEE.toString(),
      isEstimate: true,
    });
    await eventually(
      () => deal(taxOfficer),
      (view) => view.taxNotices.length === 2,
      'thông báo thuế',
    );
    await tx(
      taxOfficer,
      taxOfficer.ok('POST /deals/:id/tax-notices', {
        params: { id: dealId },
        body: { action: 'ATTEST' },
      }),
    );
    const view = await deal(seller.client);
    expect(view.state).toBe('TAX_NOTICED');
    expect(view.taxNotices.map((notice) => [notice.obligation, notice.amount]).sort()).toEqual([
      ['PIT', SELLER_TAX.toString()],
      ['REGISTRATION_FEE', BUYER_FEE.toString()],
    ]);
  });

  it('lets each side pay its own obligation', async () => {
    expect((await deal(seller.client)).nextSteps.map((step) => step.action)).toContain(
      'PAY_OBLIGATION',
    );
    await lock(seller.client, 'SELLER_TAX', SELLER_TAX);
    await action(seller.client, { action: 'APPROVE_FUNDS', amount: SELLER_TAX.toString() });
    await action(seller.client, { action: 'PAY_OBLIGATION' });
    await lock(buyer.client, 'BUYER_FEE', BUYER_FEE);
    await action(buyer.client, { action: 'APPROVE_FUNDS', amount: BUYER_FEE.toString() });
    await action(buyer.client, { action: 'PAY_OBLIGATION' });
    expect((await deal(buyer.client)).state).toBe('TAX_PAID');
  });

  it('settles in one approval by someone other than the submitting officer', async () => {
    const registration = await officer.ok<{ id: string; txRequest: TxRequest }>(
      'POST /deals/:id/registration',
      {
        params: { id: dealId },
        body: {
          dossierNo: 'DEMO-HS-0001',
          certificate: {
            serial: 'DEMO-GCN-1001',
            registryNo: 'DEMO-VS-1001',
            issuedOn: '2026-12-22',
          },
        },
      },
    );
    await signAndIndex(officer, signer, registration);
    const submitted = await officer.ok<{
      nextSteps: { action: string }[];
      waitingFor: { actor: string }[];
    }>('GET /deals/:id', { params: { id: dealId } });
    expect(submitted.nextSteps.map((step) => step.action)).not.toContain('APPROVE_REGISTRATION');
    expect(submitted.waitingFor.map((step) => step.actor)).toContain('LAND_APPROVER');
    const self = await officer.call('POST /registrations/:id/approve', {
      params: { id: registration.id },
    });
    expect(self.body.code).toBe('SAME_PERSON');
    const approve = () =>
      approver.ok<{ txRequest: TxRequest }>('POST /registrations/:id/approve', {
        params: { id: registration.id },
      });
    const first = await approve();
    // The chain call was never sent (or failed): asking again reuses the LIS entry and its registryRef (D06).
    const again = await approve();
    expect(again.txRequest.args).toEqual(first.txRequest.args);
    await tx(approver, Promise.resolve(again));
    expect((await deal(buyer.client)).state).toBe('SETTLED');
    const mine = await buyer.client.ok<{ landCode: string }[]>('GET /parcels/mine');
    expect(mine.map((item) => item.landCode)).toContain(LAND_CODE);
    expect(
      (await seller.client.ok<{ landCode: string }[]>('GET /parcels/mine')).map(
        (item) => item.landCode,
      ),
    ).not.toContain(LAND_CODE);
  });

  it('pays the seller and the treasury through the bank', async () => {
    const view = await eventually(
      () => deal(seller.client),
      (current) =>
        current.money.payouts.length === 3 &&
        current.money.payouts.every((payout) => payout.status === 'CONFIRMED'),
      'chi trả',
    );
    expect(view.money.payouts.map((payout) => [payout.beneficiary, payout.amount]).sort()).toEqual([
      ['SELLER', PRICE.toString()],
      ['TREASURY', BUYER_FEE.toString()],
      ['TREASURY', SELLER_TAX.toString()],
    ]);
    expect(view.taxNotices.every((notice) => notice.paidAt !== null)).toBe(true);
    expect(view.nextSteps).toEqual([]);
  });

  it('flags the deal for anti-money-laundering review by its value', async () => {
    const alerts = await staff('auditor').ok<{ items: { deal_id: string; rule_code: string }[] }>(
      'GET /admin/aml-alerts',
      { query: { limit: '100' } },
    );
    expect(
      alerts.items.filter((alert) => alert.deal_id === dealId).map((alert) => alert.rule_code),
    ).toContain('LARGE_VALUE');
  });
});
