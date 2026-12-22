import { LOCAL_ACCOUNT_INDEX, type TxRequest } from '@land/chain';
import { ApiClient, bindWallet, createSigner, login, signAndIndex, upload } from './client.js';
import { SPARE_ACCOUNT, type World } from './world.js';

/** Sample citizens of mock VNeID and the Hardhat account each one signs with. */
export const CITIZEN_ACCOUNT = {
  seller: LOCAL_ACCOUNT_INDEX.seller,
  'co-holder': LOCAL_ACCOUNT_INDEX.coHolder,
  buyer: LOCAL_ACCOUNT_INDEX.buyer,
  heir: SPARE_ACCOUNT.heir,
} as const;
export type Citizen = keyof typeof CITIZEN_ACCOUNT;

/** Debt the mortgage on DEMO-0003 secures: with a 3 tỷ sale, 60 triệu tax and 1 tỷ debt the seller keeps 1,94 tỷ. */
const DEMO_SECURED_AMOUNT = '1000000000';

interface SeedStack {
  apiUrl: string;
  rpcUrl: string;
}

/** The five LIS parcels of mock-gateway, each set up for one kind of sale the prompt asks to show (13.2). */
export const DEMO_PARCELS = {
  plain: 'DEMO-0001',
  joint: 'DEMO-0002',
  mortgaged: 'DEMO-0003',
  planning: 'DEMO-0004',
  seized: 'DEMO-0005',
} as const;

export interface DemoSeed {
  /** Parcel id by land code. */
  parcels: Record<string, string>;
}

const staffClient = (stack: SeedStack, world: World, person: string) => {
  const session = world.staff[person];
  if (!session) throw new Error(`Không có cán bộ mẫu ${person}`);
  return new ApiClient(stack.apiUrl, new Map(session.cookies));
};

/** Logs a citizen in, binds their wallet and has the land officer register it on chain. */
export async function registerCitizen(
  stack: SeedStack,
  world: World,
  person: Citizen,
): Promise<{ client: ApiClient; wallet: `0x${string}`; partyId: string }> {
  const signer = createSigner(stack.rpcUrl);
  const client = await login(stack.apiUrl, person);
  const wallet = (await signer.accounts())[CITIZEN_ACCOUNT[person]];
  if (!wallet) throw new Error(`Thiếu tài khoản Hardhat cho ${person}`);
  await bindWallet(client, signer, wallet, 'PERSONAL');
  const me = await client.ok<{ party: { id: string }; wallets: { onChain: boolean }[] }>('GET /me');
  if (!me.wallets.some((item) => item.onChain)) {
    const officer = staffClient(stack, world, 'land-officer');
    await signAndIndex(
      officer,
      signer,
      await officer.ok('POST /identities/:id/register-tx', { params: { id: me.party.id } }),
    );
  }
  return { client, wallet, partyId: me.party.id };
}

/** The two-officer issue of a parcel record from the land information system; returns the parcel id. */
export async function mintParcel(
  stack: SeedStack,
  world: World,
  landCode: string,
): Promise<string> {
  const signer = createSigner(stack.rpcUrl);
  const officer = staffClient(stack, world, 'land-officer');
  const approver = staffClient(stack, world, 'land-approver');
  const basis = await upload(officer, 'LEGAL_BASIS', `căn cứ cấp bản ghi ${landCode}`);
  const { id } = await officer.ok<{ id: string }>('POST /change-requests', {
    body: { kind: 'MINT', landCode, legalBasisDocId: basis },
  });
  await signAndIndex(
    officer,
    signer,
    await officer.ok('POST /change-requests/:id/submit-tx', { params: { id } }),
  );
  await signAndIndex(
    approver,
    signer,
    await approver.ok('POST /change-requests/:id/decision-tx', {
      params: { id },
      body: { decision: 'APPROVE' },
    }),
  );
  const parcel = await officer.ok<{ id: string }>('GET /staff/parcels/:code', {
    params: { code: landCode },
  });
  return parcel.id;
}

/** Brings every demo parcel on chain through the two-officer MINT, then adds its restriction (prompt 13.2). */
export async function seedDemo(stack: SeedStack, world: World): Promise<DemoSeed> {
  const signer = createSigner(stack.rpcUrl);
  const enforcer = staffClient(stack, world, 'enforcer');
  const tx = (client: ApiClient, reply: Promise<{ txRequest: TxRequest }>) =>
    reply.then((body) => signAndIndex(client, signer, body));
  for (const person of Object.keys(CITIZEN_ACCOUNT) as Citizen[])
    await registerCitizen(stack, world, person);

  const parcels: Record<string, string> = {};
  for (const landCode of Object.values(DEMO_PARCELS))
    parcels[landCode] = await mintParcel(stack, world, landCode);
  const decision = (label: string) => upload(enforcer, 'RESTRICTION_DECISION', label);
  const parcelId = (code: string) => parcels[code] ?? '';
  await tx(
    enforcer,
    enforcer.ok('POST /parcels/:id/mortgages', {
      params: { id: parcelId(DEMO_PARCELS.mortgaged) },
      body: {
        lenderOrgId: world.organizations.mortgageBank,
        securedAmount: DEMO_SECURED_AMOUNT,
        basisNo: 'HĐTC-DEMO-01',
        basisDocId: await decision('hợp đồng thế chấp'),
      },
    }),
  );
  await tx(
    enforcer,
    enforcer.ok('POST /parcels/:id/restrictions', {
      params: { id: parcelId(DEMO_PARCELS.planning) },
      body: {
        kind: 'INFO_PLANNING',
        basisNo: 'QĐ-QH-DEMO-01',
        basisDocId: await decision('quyết định quy hoạch'),
      },
    }),
  );
  await tx(
    enforcer,
    enforcer.ok('POST /parcels/:id/restrictions', {
      params: { id: parcelId(DEMO_PARCELS.seized) },
      body: {
        kind: 'SEIZURE',
        basisNo: 'QĐ-KB-DEMO-01',
        basisDocId: await decision('quyết định kê biên'),
      },
    }),
  );
  return { parcels };
}
