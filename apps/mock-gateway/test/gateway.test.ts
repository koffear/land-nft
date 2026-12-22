import { type IncomingMessage, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type Deployment,
  LOCAL_ACCOUNT_INDEX,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  bankRef,
  signGatewayRequest,
  verifyGatewayRequest,
  vndSettlementTokenAbi,
} from '@land/chain';
import { type LocalChain, deployContracts, startChain } from '@land/devstack';
import { http, type Address, type Hex, createPublicClient, createWalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createBankChain } from '../src/bank.js';
import { startGateway } from '../src/gateway.js';

/** Hardhat's public test key for account 5, the escrow bank (prompt section 14). */
const BANK_KEY: Hex = '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba';
const SECRET = 'test-only-secret-at-least-32-characters';
const REDIRECT = 'http://127.0.0.1:1/auth/vneid/callback';
const WAIT_STEP_MS = 50;
const WAIT_LIMIT_MS = 20_000;

interface Received {
  path: string;
  body: Record<string, unknown>;
}

let chain: LocalChain;
let deployment: Deployment;
let gateway: Awaited<ReturnType<typeof startGateway>>;
let accounts: Address[];
let receiver: ReturnType<typeof createServer>;
const received: Received[] = [];
const publicClient = () => createPublicClient({ transport: http(chain.rpcUrl), cacheTime: 0 });

async function readAll(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const chunk of request) text += String(chunk);
  return text;
}

async function call(method: 'GET' | 'POST', path: string, body?: unknown, secret = SECRET) {
  const text = body === undefined ? '' : JSON.stringify(body);
  const response = await fetch(`${gateway.url}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...signGatewayRequest(secret, { method, path, body: text }),
    },
    ...(body === undefined ? {} : { body: text }),
  });
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + WAIT_LIMIT_MS;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Hết thời gian chờ callback');
    await new Promise((resolve) => setTimeout(resolve, WAIT_STEP_MS));
  }
}

const bankEvents = (key: string) =>
  received.filter(
    (event) => event.path === '/internal/bank/events' && event.body.idempotencyKey === key,
  );
const balanceOf = (account: Address) =>
  publicClient().readContract({
    address: deployment.contracts.VNDSettlementToken,
    abi: vndSettlementTokenAbi,
    functionName: 'balanceOf',
    args: [account],
  });

beforeAll(async () => {
  chain = await startChain();
  deployment = await deployContracts(chain.rpcUrl);
  accounts = await createWalletClient({ transport: http(chain.rpcUrl) }).getAddresses();
  receiver = createServer((request, response) => {
    void readAll(request).then((body) => {
      const header = (name: string) => {
        const value = request.headers[name];
        return typeof value === 'string' ? value : undefined;
      };
      const path = request.url ?? '';
      const valid = verifyGatewayRequest(SECRET, {
        method: 'POST',
        path,
        body,
        timestamp: header(TIMESTAMP_HEADER),
        signature: header(SIGNATURE_HEADER),
      });
      if (valid) received.push({ path, body: JSON.parse(body) as Record<string, unknown> });
      response.writeHead(valid ? 204 : 401).end();
    });
  });
  await new Promise<void>((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  gateway = await startGateway({
    port: 0,
    hmacSecret: SECRET,
    callbackUrl: `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`,
    vneidRedirectUrl: REDIRECT,
    faultsEnabled: true,
    bank: createBankChain(chain.rpcUrl, BANK_KEY, deployment.contracts.VNDSettlementToken),
    log: () => undefined,
  });
}, 120_000);

afterAll(async () => {
  await gateway.close();
  receiver.close();
  chain.stop();
});

beforeEach(async () => {
  await call('POST', '/dev/faults/clear');
});

describe('mock-gateway: ngân hàng', () => {
  const buyer = () => accounts[LOCAL_ACCOUNT_INDEX.buyer] ?? '0x';
  const lock = (key: string, amount: string, ref: string) => ({
    idempotencyKey: key,
    kind: 'LOCK',
    account: buyer(),
    amount,
    bankRef: bankRef('bank', ref),
  });

  it('ký bằng khóa của tài khoản ngân hàng ký quỹ trên Hardhat', () => {
    expect(privateKeyToAccount(BANK_KEY).address).toBe(accounts[LOCAL_ACCOUNT_INDEX.escrowBank]);
  });

  it('gửi lặp cùng khóa không tạo lệnh thứ hai', async () => {
    await call('POST', '/bank/accounts', { account: buyer(), available: '5000000000' });
    const first = await call('POST', '/bank/orders', lock('lock-1', '3000000000', 'L1'));
    const again = await call('POST', '/bank/orders', lock('lock-1', '3000000000', 'L1'));
    expect([first.status, again.status]).toEqual([202, 200]);
    expect(again.json.orderId).toBe(first.json.orderId);
    await waitFor(() => bankEvents('lock-1').length === 1);
    expect(bankEvents('lock-1')[0]?.body.status).toBe('CONFIRMED');
    expect(await balanceOf(buyer())).toBe(3_000_000_000n);
    expect((await call('GET', '/bank/summary')).json).toEqual({
      frozen: '3000000000',
      receipts: '3000000000',
    });
  });

  it('cùng khóa khác nội dung bị từ chối', async () => {
    const conflict = await call('POST', '/bank/orders', lock('lock-1', '1', 'L1'));
    expect([conflict.status, conflict.json.code]).toEqual([409, 'IDEMPOTENCY_CONFLICT']);
  });

  it('chi trả lại cùng khóa không tạo hai lệnh chi', async () => {
    const payout = {
      idempotencyKey: 'pay-1',
      kind: 'PAYOUT',
      account: buyer(),
      amount: '1000000000',
      bankRef: bankRef('bank', 'P1'),
    };
    await call('POST', '/bank/orders', payout);
    await call('POST', '/bank/orders', payout);
    await waitFor(() => bankEvents('pay-1').length === 1);
    expect((await call('GET', '/bank/orders/pay-1')).json.status).toBe('CONFIRMED');
    expect(await balanceOf(buyer())).toBe(2_000_000_000n);
    expect((await call('GET', '/bank/summary')).json).toEqual({
      frozen: '2000000000',
      receipts: '2000000000',
    });
  });

  it('không đủ tiền thì lệnh phong tỏa thất bại, chuỗi không đổi', async () => {
    await call('POST', '/bank/orders', lock('lock-big', '999000000000', 'L2'));
    await waitFor(() => bankEvents('lock-big').length === 1);
    expect(bankEvents('lock-big')[0]?.body).toMatchObject({
      status: 'FAILED',
      reason: 'INSUFFICIENT_FUNDS',
    });
    expect(await balanceOf(buyer())).toBe(2_000_000_000n);
  });

  it('lỗi gửi lặp: callback đến hai lần nhưng chỉ một lệnh trên chuỗi', async () => {
    await call('POST', '/dev/faults', { group: 'bank', mode: 'duplicate' });
    await call('POST', '/bank/orders', lock('lock-dup', '100', 'L3'));
    await waitFor(() => bankEvents('lock-dup').length === 2);
    expect(await balanceOf(buyer())).toBe(2_000_000_100n);
  });

  it('lỗi trễ, hết thời gian và từ chối', async () => {
    const DELAY_MS = 300;
    await call('POST', '/dev/faults', { group: 'lis', mode: 'delay', delayMs: DELAY_MS });
    const started = Date.now();
    expect((await call('GET', '/lis/parcels/DEMO-0001')).status).toBe(200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(DELAY_MS);

    await call('POST', '/dev/faults', { group: 'lis', mode: 'timeout', delayMs: 10 });
    await expect(call('GET', '/lis/parcels/DEMO-0001')).rejects.toThrow();

    await call('POST', '/dev/faults', { group: 'tax', mode: 'reject' });
    const rejected = await call('POST', '/tax/declarations', {});
    expect([rejected.status, rejected.json.code]).toEqual([503, 'GATEWAY_REJECTED']);
  });

  it('từ chối yêu cầu sai chữ ký', async () => {
    const forged = await call(
      'GET',
      '/bank/summary',
      undefined,
      'wrong-secret-wrong-secret-wrong!',
    );
    expect([forged.status, forged.json.code]).toEqual([401, 'BAD_SIGNATURE']);
  });
});

describe('mock-gateway: LIS và thuế', () => {
  it('ghi sổ lặp cùng hồ sơ trả cùng số vào sổ', async () => {
    const entry = {
      dossierNo: 'HS-1',
      landCode: 'DEMO-0001',
      newHolderIdNumbers: ['DEMO000000003'],
    };
    const first = await call('POST', '/lis/registrations', entry);
    const again = await call('POST', '/lis/registrations', entry);
    expect(again.json).toEqual(first.json);
    const conflict = await call('POST', '/lis/registrations', {
      ...entry,
      newHolderIdNumbers: ['DEMO000000004'],
    });
    expect(conflict.status).toBe(409);
  });

  it('tính thuế theo quy tắc truyền vào, miễn thuế ghi lý do, nộp lại không phát hành thêm', async () => {
    const declaration = {
      declarationId: 'TK-1',
      price: '3000000000',
      rules: {
        seller: { code: 'PIT_LAND_TRANSFER', rate: '0.02' },
        buyer: { code: 'REGISTRATION_FEE', rate: '0.005' },
      },
      exemptions: {},
    };
    const first = await call('POST', '/tax/declarations', declaration);
    await waitFor(() => received.some((event) => event.body.declarationId === 'TK-1'));
    const notice = received.find((event) => event.body.declarationId === 'TK-1')?.body;
    expect(notice?.notices).toEqual([
      {
        obligation: 'PIT',
        payerRole: 'SELLER',
        ruleCode: 'PIT_LAND_TRANSFER',
        amount: '60000000',
        exemptionReason: null,
      },
      {
        obligation: 'REGISTRATION_FEE',
        payerRole: 'BUYER',
        ruleCode: 'REGISTRATION_FEE',
        amount: '15000000',
        exemptionReason: null,
      },
    ]);
    const again = await call('POST', '/tax/declarations', declaration);
    expect(again.json.noticeNo).toBe(first.json.noticeNo);
    expect(received.filter((event) => event.body.declarationId === 'TK-1')).toHaveLength(1);

    await call('POST', '/tax/declarations', {
      ...declaration,
      declarationId: 'TK-2',
      exemptions: { seller: 'Chuyển nhượng giữa vợ chồng' },
    });
    await waitFor(() => received.some((event) => event.body.declarationId === 'TK-2'));
    const exempt = received.find((event) => event.body.declarationId === 'TK-2')?.body.notices;
    expect(exempt).toMatchObject([
      { amount: '0', exemptionReason: 'Chuyển nhượng giữa vợ chồng' },
      { amount: '15000000' },
    ]);
  });
});

describe('mock-gateway: VNeID', () => {
  it('chỉ chuyển về địa chỉ đã cấu hình, mã đăng nhập dùng một lần, kết quả có chữ ký', async () => {
    const bad = await fetch(
      `${gateway.url}/vneid/authorize?redirect_uri=${encodeURIComponent('https://evil.example')}&state=s`,
    );
    expect(bad.status).toBe(400);
    const page = await fetch(
      `${gateway.url}/vneid/authorize?redirect_uri=${encodeURIComponent(REDIRECT)}&state=s1`,
    );
    expect(await page.text()).toContain('Nguyễn Văn Mẫu');

    const chosen = await fetch(`${gateway.url}/vneid/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ person: 'buyer', state: 's1' }),
      redirect: 'manual',
    });
    expect(chosen.status).toBe(303);
    const location = new URL(chosen.headers.get('location') ?? '');
    expect(location.searchParams.get('state')).toBe('s1');
    const code = location.searchParams.get('code');

    const token = await call('POST', '/vneid/token', { code });
    expect(token.status).toBe(200);
    const assertion = String(token.json.assertion);
    expect(JSON.parse(assertion)).toMatchObject({ person: { fullName: 'Trần Thị Mẫu' } });
    const signature = {
      timestamp: String(token.json[TIMESTAMP_HEADER]),
      signature: String(token.json[SIGNATURE_HEADER]),
    };
    expect(
      verifyGatewayRequest(SECRET, {
        method: 'VNEID',
        path: '/vneid/token',
        body: assertion,
        ...signature,
      }),
    ).toBe(true);

    expect((await call('POST', '/vneid/token', { code })).json.code).toBe('INVALID_CODE');
  });
});
