import { signGatewayRequest } from '@land/chain';
import { createDatabase } from '@land/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ApiClient, SPARE_ACCOUNT, login, signAndIndex, upload } from '@land/devstack';
import { account, anonymous, citizen, signer, stack, staff } from './support/actors.js';
import { Deal, mint, tx } from './support/deals.js';

const db = createDatabase(stack.databaseUrl);
afterAll(() => db.destroy());

const enforcer = staff('enforcer');
const officer = staff('land-officer');
let seller: Awaited<ReturnType<typeof citizen>>;
let buyer: Awaited<ReturnType<typeof citizen>>;
let heir: Awaited<ReturnType<typeof citizen>>;
let stranger: ApiClient;
let seizedParcel = '';

beforeAll(async () => {
  [seller, buyer, heir] = [await citizen('seller'), await citizen('buyer'), await citizen('heir')];
  stranger = await login(stack.apiUrl, 'officer-free');
  seizedParcel = await mint('DEMO-0005', heir.client);
});

describe('định danh', () => {
  it('lists who still waits for an on-chain identity, with the checks behind it', async () => {
    const pending =
      await officer.ok<{ partyId: string; checks: { rule: string; passed: boolean }[] }[]>(
        'GET /identities/pending',
      );
    expect(pending.every((item) => item.checks.length > 0)).toBe(true);
    expect(pending.map((item) => item.partyId)).not.toContain(heir.partyId);
  });
});

describe('kê biên', () => {
  it('blocks a trade until the authority lifts it', async () => {
    const decision = await upload(enforcer, 'RESTRICTION_DECISION', 'quyết định kê biên');
    const { id } = await enforcer
      .ok<{ id: string }>('POST /parcels/:id/restrictions', {
        params: { id: seizedParcel },
        body: { kind: 'SEIZURE', basisNo: 'KB-0005', basisDocId: decision },
      })
      .then(async (reply) => {
        await signAndIndex(enforcer, signer, reply as never);
        return reply;
      });
    const found = await enforcer.ok<{ id: string; restrictions: { kind: string }[] }>(
      'GET /staff/parcels/:code',
      { params: { code: 'DEMO-0005' } },
    );
    expect(found).toMatchObject({ id: seizedParcel, restrictions: [{ kind: 'SEIZURE' }] });
    expect(
      (await heir.client.call('GET /staff/parcels/:code', { params: { code: 'DEMO-0005' } })).body
        .code,
    ).toBe('ROLE_REQUIRED');
    const blocked = await anonymous().ok('GET /public/parcels/:code', {
      params: { code: 'DEMO-0005' },
    });
    expect(blocked).toMatchObject({ transferBlocked: true });
    expect(JSON.stringify(blocked)).not.toContain('SEIZURE');
    expect(
      await anonymous().ok('GET /public/parcels/:code/verify', { params: { code: 'DEMO-0005' } }),
    ).toMatchObject({ transferBlockedMatches: true });
    const check = await heir.client.ok<{
      eligible: boolean;
      checks: { rule: string; passed: boolean }[];
    }>('POST /deals/eligibility-check', {
      body: { parcelId: seizedParcel, buyerWallet: buyer.wallet, price: '1000000000' },
    });
    expect(check.checks.find((item) => item.rule === 'NOT_BLOCKED')?.passed).toBe(false);
    const lift = await upload(enforcer, 'LIFT_DECISION', 'quyết định giải tỏa kê biên');
    await tx(
      enforcer,
      enforcer.ok('POST /restrictions/:id/lift', { params: { id }, body: { liftDocId: lift } }),
    );
    expect(
      await anonymous().ok('GET /public/parcels/:code', { params: { code: 'DEMO-0005' } }),
    ).toMatchObject({ transferBlocked: false });
  });
});

describe('chia sẻ hồ sơ', () => {
  it('shows the chosen fields to a signed-in viewer with the link, a limited number of times', async () => {
    const grant = await heir.client.ok<{ id: string; token: string }>(
      'POST /parcels/:id/share-grants',
      {
        params: { id: seizedParcel },
        body: { fields: ['land_code', 'area_m2'], maxViews: 1, days: 1 },
      },
    );
    const { fields: shown } = await stranger.ok<{ fields: Record<string, unknown> }>(
      'GET /share/:token',
      { params: { token: grant.token } },
    );
    expect(Object.keys(shown)).toEqual(expect.arrayContaining(['landCode', 'areaM2']));
    expect(shown).not.toHaveProperty('holders');
    expect(
      (await stranger.call('GET /share/:token', { params: { token: grant.token } })).status,
    ).toBe(410);
    const second = await heir.client.ok<{ id: string; token: string }>(
      'POST /parcels/:id/share-grants',
      { params: { id: seizedParcel }, body: { fields: ['holders'], maxViews: 5, days: 1 } },
    );
    expect(
      (await heir.client.call('DELETE /share-grants/:id', { params: { id: second.id } })).status,
    ).toBe(204);
    expect(
      (await stranger.call('GET /share/:token', { params: { token: second.token } })).status,
    ).toBe(410);
  });

  it('lets the holder see and withdraw what they consented to', async () => {
    const grant = await heir.client.ok<{ token: string }>('POST /parcels/:id/share-grants', {
      params: { id: seizedParcel },
      body: { fields: ['land_code'], maxViews: 5, days: 1 },
    });
    const consents =
      await heir.client.ok<{ id: string; withdrawnAt: string | null }[]>('GET /me/consents');
    const open = consents.filter((consent) => consent.withdrawnAt === null);
    expect(open.length).toBeGreaterThan(0);
    for (const consent of open)
      expect(
        (await heir.client.call('DELETE /me/consents/:id', { params: { id: consent.id } })).status,
      ).toBe(204);
    expect(
      (await stranger.call('GET /share/:token', { params: { token: grant.token } })).status,
    ).toBe(410);
  });

  it('hides the full record from anyone but holders and staff', async () => {
    expect(
      (
        await heir.client.ok<{ landCode: string }>('GET /parcels/:id', {
          params: { id: seizedParcel },
        })
      ).landCode,
    ).toBe('DEMO-0005');
    expect((await stranger.call('GET /parcels/:id', { params: { id: seizedParcel } })).status).toBe(
      404,
    );
  });
});

describe('thế chấp', () => {
  it('needs the bank to commit to the release before notarization, then lets both sides cancel', async () => {
    const parcelId = await mint('DEMO-0003', seller.client);
    const basis = await upload(enforcer, 'RESTRICTION_DECISION', 'hợp đồng thế chấp đã đăng ký');
    const mortgage = await enforcer.ok<{ id: string; txRequest: never }>(
      'POST /parcels/:id/mortgages',
      {
        params: { id: parcelId },
        body: {
          lenderOrgId: stack.world.organizations.mortgageBank,
          securedAmount: '500000000',
          basisNo: 'TC-0003',
          basisDocId: basis,
        },
      },
    );
    await signAndIndex(enforcer, signer, mortgage);
    const deal = await Deal.open(
      seller.client,
      buyer.wallet,
      parcelId,
      1_000_000_000n,
      100_000_000n,
    );
    await deal.fund(buyer.client);
    const bank = staff('mortgage-bank');
    expect((await deal.view(bank)).nextSteps.map((step) => step.action)).toEqual([
      'MORTGAGE_RELEASE',
    ]);
    const notary = staff('notary');
    const early = await notary.call('POST /deals/:id/notarization', {
      params: { id: deal.id },
      body: {
        notarialNo: 'CC-TC',
        form: 'PAPER',
        documentId: await upload(notary, 'NOTARIZED_CONTRACT', 'hợp đồng'),
      },
    });
    expect(early.body.code).toBe('CONTRACT_REVERT');
    const release = await upload(bank, 'MORTGAGE_RELEASE', 'cam kết giải chấp');
    await tx(
      bank,
      bank.ok('POST /deals/:id/mortgage-release', {
        params: { id: deal.id },
        body: { payoff: '400000000', releaseDocId: release },
      }),
    );
    expect((await deal.view(bank)).nextSteps).toEqual([]);

    await deal.act(seller.client, { action: 'VOTE_CANCEL', sellerShare: '0' });
    const notifications = await buyer.client.ok<{
      items: { id: string; template: string; readAt: string | null }[];
    }>('GET /notifications');
    const vote = notifications.items.find(
      (item) => item.template === 'DEAL_CANCEL_VOTED' && item.readAt === null,
    );
    if (!vote) throw new Error('Bên mua chưa nhận được thông báo đề nghị hủy');
    expect(
      (await buyer.client.call('POST /notifications/:id/read', { params: { id: vote.id } })).status,
    ).toBe(204);
    await deal.act(buyer.client, { action: 'VOTE_CANCEL', sellerShare: '0' });
    expect(await deal.settledPayouts(buyer.client, 1)).toEqual([['BUYER_REFUND', '1000000000']]);

    const lifted = await upload(enforcer, 'LIFT_DECISION', 'xóa đăng ký thế chấp');
    await tx(
      enforcer,
      enforcer.ok('POST /mortgages/:id/release', {
        params: { id: mortgage.id },
        body: { liftDocId: lifted },
      }),
    );
    const detail = await seller.client.ok<{ restrictions: unknown[] }>('GET /parcels/:id', {
      params: { id: parcelId },
    });
    expect(detail.restrictions).toEqual([]);
  });
});

describe('quyền của chủ thể dữ liệu', () => {
  it('keeps land records the law requires and erases the rest', async () => {
    const kept = await heir.client.ok<{ status: string; legalReason: string | null }>(
      'POST /me/data-requests',
      { body: { kind: 'DELETION' } },
    );
    expect(kept.status).toBe('REJECTED');
    expect(kept.legalReason).not.toBeNull();
    const erased = await stranger.ok<{ status: string }>('POST /me/data-requests', {
      body: { kind: 'DELETION' },
    });
    expect(erased.status).toBe('COMPLETED');
  });
});

describe('khôi phục ví', () => {
  it('swaps the wallet only after the objection window and an officer confirmation', async () => {
    const replacement = await account(SPARE_ACCOUNT.recovery);
    const { message } = await heir.client.ok<{ message: string }>('POST /auth/wallet/nonce', {
      body: { address: replacement },
    });
    const signature = await signer.signMessage(replacement, message);
    const evidence = await upload(
      heir.client,
      'IDENTITY_EVIDENCE',
      'đơn đề nghị khôi phục ví',
      true,
    );
    const request = await heir.client.ok<{ id: string; status: string }>('POST /wallets/recovery', {
      body: { message, signature, evidenceDocId: evidence },
    });
    expect(request.status).toBe('WAITING');
    const own = await heir.client.ok<{ id: string; status: string }[]>('GET /wallets/recoveries');
    expect(own).toEqual([expect.objectContaining({ id: request.id, status: 'WAITING' })]);
    expect(await stranger.ok('GET /wallets/recoveries')).toEqual([]);
    const queue = await officer.ok<{ id: string; newWallet: string }[]>('GET /wallets/recoveries');
    expect(queue.find((item) => item.id === request.id)?.newWallet).toBe(replacement);
    const early = await officer.call('POST /wallets/recovery/:id/advance', {
      params: { id: request.id },
      body: { action: 'CONFIRM' },
    });
    expect(early.body.code).toBe('INVALID_STATE');
    await db
      .updateTable('wallet_recoveries')
      .set({ wait_until: new Date(Date.now() - 1000) })
      .where('id', '=', request.id)
      .execute();
    const ready = await officer.ok<{ id: string; status: string }[]>('GET /wallets/recoveries');
    expect(ready.find((item) => item.id === request.id)?.status).toBe('READY');
    await tx(
      officer,
      officer.ok('POST /wallets/recovery/:id/advance', {
        params: { id: request.id },
        body: { action: 'CONFIRM' },
      }),
    );
    const me = await heir.client.ok<{ wallets: { address: string }[] }>('GET /me');
    expect(me.wallets.map((wallet) => wallet.address)).toContain(replacement.toLowerCase());
  });
});

describe('tài liệu', () => {
  const content = (text: string) => Buffer.from(text, 'utf8').toString('base64');

  it('accepts only the file types it can check, and gives a file back only to who may read it', async () => {
    const wrong = await heir.client.call('POST /documents', {
      body: {
        kind: 'LEGAL_BASIS',
        contentBase64: content('<script>'),
        containsPersonalData: false,
      },
    });
    expect(wrong.body.code).toBe('INVALID_INPUT');
    const { id } = await heir.client.ok<{ id: string }>('POST /documents', {
      body: {
        kind: 'IDENTITY_EVIDENCE',
        contentBase64: content('%PDF-1.4 bản sao giấy tờ'),
        containsPersonalData: true,
      },
    });
    const back = await heir.client.ok<{ contentBase64: string }>('GET /documents/:id', {
      params: { id },
    });
    expect(Buffer.from(back.contentBase64, 'base64').toString('utf8')).toBe(
      '%PDF-1.4 bản sao giấy tờ',
    );
    expect((await stranger.call('GET /documents/:id', { params: { id } })).status).toBe(404);
  });

  it('refuses to serve a file whose fingerprint no longer matches', async () => {
    const { id } = await heir.client.ok<{ id: string }>('POST /documents', {
      body: {
        kind: 'LEGAL_BASIS',
        contentBase64: content('%PDF-1.4 gốc'),
        containsPersonalData: false,
      },
    });
    await db
      .updateTable('documents')
      .set({ content_hash: Buffer.alloc(32) })
      .where('id', '=', id)
      .execute();
    expect((await heir.client.call('GET /documents/:id', { params: { id } })).body.code).toBe(
      'DOCUMENT_TAMPERED',
    );
  });
});

describe('theo dõi giao dịch', () => {
  it('reports a hash the chain has not seen as pending', async () => {
    const hash = `0x${'ab'.repeat(32)}`;
    expect(await heir.client.ok('GET /tx/:hash', { params: { hash } })).toEqual({
      hash,
      status: 'PENDING',
      indexed: false,
    });
  });
});

describe('cổng tích hợp', () => {
  it('accepts only signed partner callbacks', async () => {
    const body = JSON.stringify({
      idempotencyKey: 'lock:khong-co',
      orderId: 'X',
      kind: 'LOCK',
      status: 'CONFIRMED',
      txHash: null,
      reason: null,
    });
    const post = (route: `POST /${string}`, payload: string, secret: string) => {
      const path = route.slice('POST '.length);
      return fetch(new URL(path, stack.apiUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...signGatewayRequest(secret, { method: 'POST', path, body: payload }),
        },
        body: payload,
      });
    };
    expect((await post('POST /internal/bank/events', body, 'x'.repeat(32))).status).toBe(401);
    const reply = await post('POST /internal/bank/events', body, stack.hmacSecret);
    expect(await reply.json()).toEqual({ applied: false });
    const tax = JSON.stringify({
      declarationId: 'sai-dinh-dang',
      noticeNo: 'TB-1',
      issuedAt: '2026-12-22T00:00:00Z',
      dueDate: '2027-01-21',
      notices: [],
    });
    expect((await post('POST /internal/tax/events', tax, stack.hmacSecret)).status).toBe(400);
  });
});

describe('thừa kế, tặng cho', () => {
  it('moves the record to the new holder through the two officers, with no money involved', async () => {
    const approver = staff('land-approver');
    const basis = await upload(officer, 'LEGAL_BASIS', 'văn bản thỏa thuận tặng cho');
    const { id } = await officer.ok<{ id: string }>('POST /change-requests', {
      body: {
        kind: 'TRANSFER_NON_SALE',
        parcelId: seizedParcel,
        payload: {
          holding: { form: 'SOLE', holders: [{ partyId: seller.partyId, representative: true }] },
        },
        legalBasisDocId: basis,
      },
    });
    await tx(officer, officer.ok('POST /change-requests/:id/submit-tx', { params: { id } }));
    await tx(
      approver,
      approver.ok('POST /change-requests/:id/decision-tx', {
        params: { id },
        body: { decision: 'APPROVE' },
      }),
    );
    const holds = async (client: ApiClient) =>
      (await client.ok<{ id: string }[]>('GET /parcels/mine')).some(
        (item) => item.id === seizedParcel,
      );
    expect(await holds(seller.client)).toBe(true);
    expect(await holds(heir.client)).toBe(false);
  });
});
