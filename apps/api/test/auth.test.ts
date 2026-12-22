import { LOCAL_ACCOUNT_INDEX } from '@land/chain';
import { describe, expect, inject, it } from 'vitest';
import { ApiClient, bindWallet, createSigner, login } from '@land/devstack';

const { apiUrl, rpcUrl } = inject('stack');
const signer = createSigner(rpcUrl);

describe('auth', () => {
  it('logs a citizen in through VNeID and shows only their own account', async () => {
    const seller = await login(apiUrl, 'seller');
    const me = await seller.ok<{
      displayName: string;
      roles: unknown[];
      party: { id: string } | null;
    }>('GET /me');
    expect(me.displayName).toBe('Nguyễn Văn Mẫu');
    expect(me.roles).toEqual([]);
    expect(me.party).not.toBeNull();
    const cookie = (await seller.raw('GET', '/me')).headers.getSetCookie();
    expect(cookie).toEqual([]);
  });

  it('refuses an unsafe request without the CSRF header', async () => {
    const seller = await login(apiUrl, 'seller');
    const reply = await seller.call('POST /auth/logout', { headers: { 'x-csrf-token': 'wrong' } });
    expect(reply.status).toBe(403);
    expect(reply.body.code).toBe('CSRF_MISMATCH');
  });

  it('binds a wallet with a one-time EIP-4361 message', async () => {
    const buyer = await login(apiUrl, 'buyer');
    const address = (await signer.accounts())[LOCAL_ACCOUNT_INDEX.buyer];
    if (!address) throw new Error('Thiếu tài khoản bên mua');
    const { message } = await buyer.ok<{ message: string }>('POST /auth/wallet/nonce', {
      body: { address },
    });
    expect(message).toContain('Chain ID: 31337');
    const signature = await signer.signMessage(address, message);
    await buyer.ok('POST /auth/wallet/verify', {
      body: { message, signature, purpose: 'PERSONAL' },
    });
    const replay = await buyer.call('POST /auth/wallet/verify', {
      body: { message, signature, purpose: 'PERSONAL' },
    });
    expect(replay.status).toBe(400);
    await bindWallet(buyer, signer, address, 'PERSONAL');
    const me = await buyer.ok<{ wallets: { address: string; purpose: string }[] }>('GET /me');
    expect(me.wallets).toEqual([
      expect.objectContaining({ address: address.toLowerCase(), purpose: 'PERSONAL' }),
    ]);
  });

  it('ends the session on logout', async () => {
    const seller = await login(apiUrl, 'seller');
    const stolen = new ApiClient(apiUrl, new Map(seller.cookies));
    await seller.ok('POST /auth/logout');
    expect((await stolen.call('GET /me')).status).toBe(401);
  });

  it('keeps the return path on this site only', async () => {
    const client = new ApiClient(apiUrl);
    const reply = await client.call('GET /auth/vneid/start', {
      query: { returnTo: '//evil.example/x' },
    });
    expect(reply.status).toBe(302);
    expect(new URL(reply.headers.get('location') ?? '').pathname).toBe('/vneid/authorize');
    expect(JSON.parse(client.cookies.get('land_vneid_state') ?? '{}')).toMatchObject({
      returnTo: '/',
    });
  });

  it.each([
    ['no state cookie', undefined],
    ['a tampered state cookie', '{not json'],
  ])('sends the browser back to sign-in on a callback with %s', async (_, cookie) => {
    const client = new ApiClient(apiUrl, new Map(cookie ? [['land_vneid_state', cookie]] : []));
    const reply = await client.call('GET /auth/vneid/callback', {
      query: { code: 'x', state: 'y' },
    });
    expect(reply.status).toBe(302);
    expect(reply.headers.get('location')).toContain('/dang-nhap?loi=phien-dang-nhap');
  });
});
