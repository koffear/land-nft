import { LOCAL_ACCOUNT_INDEX, landEscrowAbi } from '@land/chain';
import { createDatabase } from '@land/db';
import { hardhatKey } from '@land/devstack';
import type { Page } from '@playwright/test';
import { type Address, type Hex, createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { e2eStack } from './stack.js';

// Things a person cannot do from the portal but a scenario needs: call the API directly,
// read the chain, move time. Each use says why in the scenario.

const DAY_SECONDS = 86_400;

/** Calls the API with the browser's session, as a crafted request from that person would. */
export async function apiAs(page: Page, method: 'GET' | 'POST', path: string, body?: object) {
  const { apiUrl } = e2eStack();
  const csrf =
    (await page.context().cookies(apiUrl)).find((cookie) => cookie.name === 'land_csrf')?.value ??
    '';
  const response = await page.request.fetch(`${apiUrl}${path}`, {
    method,
    headers: { 'x-csrf-token': csrf, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { data: body }),
  });
  return { status: response.status(), body: (await response.json()) as Record<string, unknown> };
}

async function rpc(method: string, params: unknown[]) {
  const response = await fetch(e2eStack().rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) throw new Error(`${method}: ${response.status}`);
}

/** Moves the local chain clock forward; deadlines on chain and in the API's steps follow it. */
export async function skipDays(days: number) {
  await rpc('evm_increaseTime', [days * DAY_SECONDS]);
  await rpc('evm_mine', []);
}

/**
 * What the contract answers if `from` sends approveAndSettle itself, bypassing the API.
 * Like the Foundry tests, `from` holds the approver role for the call, so only the
 * same-person rule can refuse. Granted and revoked with real transactions: rolling the
 * chain back would rewind blocks the indexer has already read.
 */
export async function simulateApproval(from: Address, onchainDealId: bigint): Promise<unknown> {
  const { rpcUrl, escrow } = e2eStack();
  const transport = http(rpcUrl);
  const client = createPublicClient({ transport });
  const admin = createWalletClient({
    account: privateKeyToAccount(hardhatKey(LOCAL_ACCOUNT_INDEX.admin)),
    transport,
  });
  const role = await client.readContract({
    address: escrow,
    abi: landEscrowAbi,
    functionName: 'APPROVER_ROLE',
  });
  const setRole = async (functionName: 'grantRole' | 'revokeRole') => {
    const hash = await admin.writeContract({
      chain: null,
      address: escrow,
      abi: landEscrowAbi,
      functionName,
      args: [role, from],
    });
    await client.waitForTransactionReceipt({ hash });
  };
  await setRole('grantRole');
  try {
    const ref: Hex = `0x${'ab'.repeat(32)}`;
    return await client
      .simulateContract({
        address: escrow,
        abi: landEscrowAbi,
        functionName: 'approveAndSettle',
        args: [onchainDealId, ref],
        account: from,
      })
      .then(
        () => null,
        (error: unknown) => error,
      );
  } finally {
    await setRole('revokeRole');
  }
}

/** The objection window is 72 hours of server time (DECISIONS T25); the API tests shorten it the same way. */
export async function endRecoveryWait() {
  const db = createDatabase(e2eStack().databaseUrl);
  try {
    await db
      .updateTable('wallet_recoveries')
      .set({ wait_until: new Date(Date.now() - 1000) })
      .where('status', '=', 'WAITING')
      .execute();
  } finally {
    await db.destroy();
  }
}

/** Share links last whole days; ending one now is how the scenario sees an expired link. */
export async function expireShareGrants() {
  const db = createDatabase(e2eStack().databaseUrl);
  try {
    await db
      .updateTable('share_grants')
      .set({ expires_at: new Date(Date.now() - 1000) })
      .execute();
  } finally {
    await db.destroy();
  }
}
