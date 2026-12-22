import { beforeAll, describe, expect, it } from 'vitest';
import { upload } from '@land/devstack';
import { anonymous, citizen, staff } from './support/actors.js';
import { Deal, mint, tx } from './support/deals.js';

const PRICE = 1_000_000_000n;
const DEPOSIT = 100_000_000n;

let seller: Awaited<ReturnType<typeof citizen>>;
let coHolder: Awaited<ReturnType<typeof citizen>>;
let buyer: Awaited<ReturnType<typeof citizen>>;
const notary = staff('notary');
const arbiter = staff('arbiter');
const enforcer = staff('enforcer');
let jointParcel = '';
/** Notarial number of the first contract; a second contract at the same office cannot reuse it. */
let firstNotarialNo = '';

beforeAll(async () => {
  [seller, coHolder, buyer] = [
    await citizen('seller'),
    await citizen('co-holder'),
    await citizen('buyer'),
  ];
  jointParcel = await mint('DEMO-0002', seller.client);
});

describe('hủy hợp đồng đã công chứng', () => {
  it('waits for the co-holder, then refunds as the cancellation says', async () => {
    const deal = await Deal.open(seller.client, buyer.wallet, jointParcel, PRICE, DEPOSIT);
    expect((await deal.view(coHolder.client)).nextSteps.map((step) => step.action)).toEqual([
      'CONSENT',
    ]);
    await deal.act(coHolder.client, { action: 'CONSENT' });
    await deal.fund(buyer.client);
    await deal.notarize();
    firstNotarialNo = `CC-${deal.id.slice(0, 8)}`;
    const document = await upload(notary, 'NOTARIAL_CANCELLATION', 'văn bản hủy hợp đồng');
    const tooMuch = await notary.call('POST /deals/:id/notarial-cancellation', {
      params: { id: deal.id },
      body: { notarialNo: 'HUY-1', documentId: document, sellerShare: (DEPOSIT + 1n).toString() },
    });
    expect(tooMuch.body.code).toBe('CONTRACT_REVERT');
    await tx(
      notary,
      notary.ok('POST /deals/:id/notarial-cancellation', {
        params: { id: deal.id },
        body: { notarialNo: 'HUY-1', documentId: document, sellerShare: DEPOSIT.toString() },
      }),
    );
    expect((await deal.view(buyer.client)).state).toBe('REFUNDED');
    expect(await deal.settledPayouts(buyer.client, 2)).toEqual([
      ['BUYER_REFUND', (PRICE - DEPOSIT).toString()],
      ['SELLER', DEPOSIT.toString()],
    ]);
  });
});

describe('tranh chấp', () => {
  it('freezes the deal until the arbiter rules, then resumes or splits', async () => {
    const deal = await Deal.open(seller.client, buyer.wallet, jointParcel, PRICE, DEPOSIT);
    await deal.act(coHolder.client, { action: 'CONSENT' });
    await deal.fund(buyer.client);
    const claim = await upload(buyer.client, 'DISPUTE_CLAIM', 'đơn tranh chấp');
    const outsider = await citizen('heir');
    expect(
      (
        await outsider.client.call('POST /deals/:id/disputes', {
          params: { id: deal.id },
          body: { claimDocId: claim },
        })
      ).status,
    ).toBe(404);
    const first = await buyer.client.ok<{ id: string; txRequest: never }>(
      'POST /deals/:id/disputes',
      { params: { id: deal.id }, body: { claimDocId: claim } },
    );
    await tx(buyer.client, Promise.resolve(first));
    expect((await deal.view(seller.client)).nextSteps).toEqual([]);
    const resume = await upload(arbiter, 'RULING', 'phán quyết tiếp tục');
    await tx(
      arbiter,
      arbiter.ok('POST /disputes/:id/ruling', {
        params: { id: first.id },
        body: { resume: true, sellerShare: '0', rulingDocId: resume },
      }),
    );
    expect((await deal.view(buyer.client)).state).toBe('FUNDED');

    const again = await upload(seller.client, 'DISPUTE_CLAIM', 'đơn tranh chấp lần hai');
    const second = await seller.client.ok<{ id: string; txRequest: never }>(
      'POST /deals/:id/disputes',
      { params: { id: deal.id }, body: { claimDocId: again } },
    );
    await tx(seller.client, Promise.resolve(second));
    const split = await upload(arbiter, 'RULING', 'phán quyết chia tiền');
    await tx(
      arbiter,
      arbiter.ok('POST /disputes/:id/ruling', {
        params: { id: second.id },
        body: { resume: false, sellerShare: DEPOSIT.toString(), rulingDocId: split },
      }),
    );
    expect(await deal.settledPayouts(seller.client, 2)).toEqual([
      ['BUYER_REFUND', (PRICE - DEPOSIT).toString()],
      ['SELLER', DEPOSIT.toString()],
    ]);
  });
});

describe('thửa đất thuộc quy hoạch', () => {
  let parcelId = '';

  it('is listed with the planning notice and no price in public', async () => {
    parcelId = await mint('DEMO-0004', seller.client);
    const basis = await upload(enforcer, 'RESTRICTION_DECISION', 'thông tin quy hoạch');
    await tx(
      enforcer,
      enforcer.ok('POST /parcels/:id/restrictions', {
        params: { id: parcelId },
        body: { kind: 'INFO_PLANNING', basisNo: 'QH-0004', basisDocId: basis },
      }),
    );
    const detail = await anonymous().ok('GET /public/parcels/:code', {
      params: { code: 'DEMO-0004' },
    });
    expect(detail).toMatchObject({ transferBlocked: false, warnings: ['INFO_PLANNING'] });
    const listing = await seller.client.ok<{ id: string }>('POST /listings', {
      body: { parcelId, askPrice: PRICE.toString(), planningDisclosed: true },
    });
    const open = await anonymous().ok<{ items: Record<string, unknown>[] }>('GET /listings');
    const shown = open.items.find((item) => item.id === listing.id);
    expect(shown).toBeDefined();
    expect(JSON.stringify(shown)).not.toContain(PRICE.toString());
    expect(
      (
        await buyer.client.call('PATCH /listings/:id', {
          params: { id: listing.id },
          body: { status: 'CLOSED' },
        })
      ).status,
    ).toBe(404);
    expect(
      await seller.client.ok('PATCH /listings/:id', {
        params: { id: listing.id },
        body: { status: 'CLOSED' },
      }),
    ).toEqual({ id: listing.id, status: 'CLOSED' });
  });

  it('takes no deposit until the buyer confirms reading the notice, and refunds on rejection', async () => {
    const deal = await Deal.open(seller.client, buyer.wallet, parcelId, PRICE, DEPOSIT);
    await deal.lock(buyer.client, 'BALANCE', PRICE);
    const unread = await buyer.client.call('POST /deals/:id/tx-requests', {
      params: { id: deal.id },
      body: { action: 'PLACE_DEPOSIT' },
    });
    expect(unread.body.code).toBe('WARNING_NOT_ACKNOWLEDGED');
    await deal.act(buyer.client, { action: 'PLACE_DEPOSIT', warningsAcknowledged: true });
    await deal.act(buyer.client, { action: 'FUND_BALANCE' });
    const reused = await notary.call('POST /deals/:id/notarization', {
      params: { id: deal.id },
      body: {
        notarialNo: firstNotarialNo,
        form: 'PAPER',
        documentId: await upload(notary, 'NOTARIZED_CONTRACT', 'hợp đồng trùng số'),
      },
    });
    expect(reused.body.code).toBe('CONFLICT');
    await deal.notarize();
    await deal.payTaxes(seller.client, buyer.client);
    const registration = await deal.submitRegistration();
    const approver = staff('land-approver');
    const reason = await upload(approver, 'REJECTION_REASON', 'lý do từ chối hồ sơ');
    await tx(
      approver,
      approver.ok('POST /registrations/:id/reject', {
        params: { id: registration },
        body: { reason: 'Hồ sơ thiếu giấy tờ', reasonDocId: reason },
      }),
    );
    const view = await deal.view(buyer.client);
    expect(view.state).toBe('REFUNDED');
    expect(view.money.heldInEscrow).toBe('0');
    expect(
      (await seller.client.ok<{ landCode: string }[]>('GET /parcels/mine')).map(
        (item) => item.landCode,
      ),
    ).toContain('DEMO-0004');
  });
});
