import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LOCAL_ACCOUNT_INDEX } from '@land/chain';
import { network } from 'hardhat';
import { type Address, getAddress } from 'viem';
import { deployLandContracts, grantRoles } from '../scripts/deployment.js';
import { localNetworkParams, parseNetworkParams } from '../scripts/network-params.js';

const { viem } = await network.create();
const accounts = (await viem.getWalletClients()).map((client) =>
  getAddress(client.account.address),
);
const account = (index: number): Address => {
  const found = accounts[index];
  assert.ok(found, `Hardhat account ${index}`);
  return found;
};
const i = LOCAL_ACCOUNT_INDEX;

describe('deployment scripts', () => {
  it('deploys, wires the escrow and grants every role to its own account', async () => {
    const admin = account(i.admin);
    const params = localNetworkParams(accounts);
    const contracts = await deployLandContracts(viem, admin, params.treasury);
    await grantRoles(viem, contracts, params.roles, admin);
    const { identity, registry, vnd, escrow } = contracts;

    assert.equal(await escrow.read.landRegistry(), getAddress(registry.address));
    assert.equal(await escrow.read.vndToken(), getAddress(vnd.address));
    assert.equal(await escrow.read.treasury(), account(i.treasury));

    const registryEscrow = await registry.read.ESCROW_ROLE();
    const tokenEscrow = await vnd.read.ESCROW_ROLE();
    assert.ok(await registry.read.hasRole([registryEscrow, escrow.address]));
    assert.ok(await vnd.read.hasRole([tokenEscrow, escrow.address]));
    for (const index of Object.values(i)) {
      const holder = account(index);
      assert.ok(!(await registry.read.hasRole([registryEscrow, holder])), `account ${index}`);
      assert.ok(!(await vnd.read.hasRole([tokenEscrow, holder])), `account ${index}`);
    }

    const officer = account(i.landOfficer);
    const approver = account(i.landApprover);
    assert.ok(await identity.read.hasRole([await identity.read.IDENTITY_ROLE(), officer]));
    assert.ok(await registry.read.hasRole([await registry.read.OFFICER_ROLE(), officer]));
    assert.ok(await escrow.read.hasRole([await escrow.read.OFFICER_ROLE(), officer]));
    assert.ok(await registry.read.hasRole([await registry.read.APPROVER_ROLE(), approver]));
    assert.ok(!(await registry.read.hasRole([await registry.read.APPROVER_ROLE(), officer])));
    assert.ok(!(await registry.read.hasRole([await registry.read.OFFICER_ROLE(), approver])));
    assert.ok(await vnd.read.hasRole([await vnd.read.BANK_ROLE(), account(i.escrowBank)]));
    assert.ok(!(await vnd.read.hasRole([await vnd.read.BANK_ROLE(), admin])));
  });

  it('rejects a network file with a missing role list or a bad address', () => {
    const roles = localNetworkParams(accounts).roles;
    const valid = { treasury: account(i.treasury), roles };
    assert.deepEqual(parseNetworkParams(valid, 'f.json'), valid);
    assert.throws(
      () => parseNetworkParams({ ...valid, roles: { ...roles, notaries: [] } }, 'f.json'),
      /roles\.notaries/,
    );
    assert.throws(
      () => parseNetworkParams({ ...valid, roles: { ...roles, arbiters: ['0x1234'] } }, 'f.json'),
      /roles\.arbiters/,
    );
    assert.throws(() => parseNetworkParams({ roles }, 'f.json'), /treasury/);
  });
});
