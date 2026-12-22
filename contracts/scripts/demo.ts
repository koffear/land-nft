import {
  LOCAL_ACCOUNT_INDEX,
  bankRef,
  certHash,
  documentHash,
  landKey,
  newIdentityId,
  newSalt,
  recordHash,
} from '@land/chain';
import { formatVnd } from '@land/domain';
import { network } from 'hardhat';
import {
  type Abi,
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  type Hex,
  decodeErrorResult,
  getAddress,
  stringToBytes,
} from 'viem';
import { deployLandContracts, grantRoles } from './deployment.js';
import { localNetworkParams } from './network-params.js';

// Five-step demo from the prompt (section 14): record, deposit and 3 billion funded,
// notarization and taxes, seizure blocks settlement, lift and settle atomically.

const PRICE = 3_000_000_000n;
const DEPOSIT = 300_000_000n;
const SELLER_TAX = 60_000_000n;
const BUYER_FEE = 15_000_000n;
const DAY = 86_400n;
const FUND_DAYS = 7n;
const NOTARIZE_DAYS = 30n;
const IDENTITY_DAYS = 365n;
const LAND_CODE = 'DEMO-0001';
const DEMO_BANK = 'DEMO-BANK';

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const accounts = (await viem.getWalletClients()).map((client) =>
  getAddress(client.account.address),
);
const at = (index: number): Address => {
  const account = accounts[index];
  if (account === undefined) throw new Error(`Thiếu tài khoản Hardhat số ${index}`);
  return account;
};
const i = LOCAL_ACCOUNT_INDEX;
const admin = at(i.admin);
const officer = at(i.landOfficer);
const approver = at(i.landApprover);
const notary = at(i.notary);
const taxOfficer = at(i.taxOfficer);
const bank = at(i.escrowBank);
const enforcer = at(i.restrictionAuthority);
const seller = at(i.seller);
const buyer = at(i.buyer);

const params = localNetworkParams(accounts);
const contracts = await deployLandContracts(viem, admin, params.treasury);
await grantRoles(viem, contracts, params.roles, admin);
const { identity, registry, vnd, escrow } = contracts;

const labels = new Map<Address, string>([
  [seller, 'Bên bán (Nguyễn Văn Mẫu)'],
  [buyer, 'Bên mua (Trần Thị Mẫu)'],
  [escrow.address, 'Ký quỹ'],
  [params.treasury, 'Kho bạc'],
]);

async function send(transaction: Promise<Hex>): Promise<void> {
  await publicClient.waitForTransactionReceipt({ hash: await transaction });
}

async function now(): Promise<bigint> {
  return (await publicClient.getBlock()).timestamp;
}

function fakeDocument(label: string): Hex {
  return documentHash(newSalt(), stringToBytes(`Tài liệu mô phỏng: ${label}`));
}

async function report(step: string, tokenId: bigint): Promise<void> {
  const holder = await registry.read.ownerOf([tokenId]);
  console.log(`\n${step}`);
  console.log(`  Người giữ bản ghi ${LAND_CODE}: ${labels.get(holder) ?? holder}`);
  for (const [account, label] of labels) {
    console.log(`  ${label.padEnd(26)} ${formatVnd(await vnd.read.balanceOf([account]))}`);
  }
}

/** The revert may come from LandRegistry inside the escrow call, so decode with both ABIs. */
function revertName(error: unknown, abi: Abi): string {
  if (!(error instanceof BaseError)) throw error;
  const reverted = error.walk((cause) => cause instanceof ContractFunctionRevertedError);
  if (!(reverted instanceof ContractFunctionRevertedError) || reverted.raw === undefined)
    throw error;
  return decodeErrorResult({ abi, data: reverted.raw }).errorName;
}

// 0. Identities: random ids, no personal data on chain.
const validUntil = (await now()) + IDENTITY_DAYS * DAY;
await send(
  identity.write.register([newIdentityId(), seller, validUntil, true], { account: officer }),
);
await send(
  identity.write.register([newIdentityId(), buyer, validUntil, true], { account: officer }),
);

// 1. Record issued by two different people.
const parcelSalt = newSalt();
const parcel = { area_m2: '120.00', land_code: LAND_CODE, land_use_code: 'ODT' };
await send(
  registry.write.propose(
    [
      {
        kind: 0,
        tokenId: 0n,
        to: seller,
        landKey: landKey(LAND_CODE),
        certHash: certHash(newSalt(), { land_code: LAND_CODE, serial: 'DEMO-GCN-0001' }),
        recordHash: recordHash(parcelSalt, parcel),
        termEnd: 0n,
        coHolders: [],
        legalBasisHash: fakeDocument('căn cứ cấp bản ghi'),
      },
    ],
    { account: officer },
  ),
);
await send(registry.write.approveChange([1n], { account: approver }));
const tokenId = await registry.read.tokenOfLand([landKey(LAND_CODE)]);
await report('Bước 1. Cán bộ lập, người khác duyệt: bản ghi thuộc bên bán', tokenId);

// 2. Deposit and full payment: 3 billion held in escrow, seller has nothing yet.
const terms = fakeDocument('thỏa thuận đặt cọc');
await send(
  vnd.write.lock([buyer, PRICE + BUYER_FEE, bankRef(DEMO_BANK, 'LOCK-1')], { account: bank }),
);
await send(vnd.write.approve([escrow.address, PRICE + BUYER_FEE], { account: buyer }));
const start = await now();
const createArgs = [
  tokenId,
  buyer,
  PRICE,
  DEPOSIT,
  start + FUND_DAYS * DAY,
  start + NOTARIZE_DAYS * DAY,
  terms,
] as const;
const { result: dealId } = await escrow.simulate.createDeal(createArgs, { account: seller });
await send(escrow.write.createDeal(createArgs, { account: seller }));
await send(escrow.write.placeDeposit([dealId, PRICE, terms], { account: buyer }));
await send(escrow.write.fundBalance([dealId], { account: buyer }));
await report('Bước 2. Bên mua đặt cọc rồi nộp đủ: tiền nằm trong ký quỹ', tokenId);

// 3. Notarization, then each side pays its own tax with its own frozen funds.
await send(
  escrow.write.attestNotarized([dealId, fakeDocument('hợp đồng công chứng')], { account: notary }),
);
await send(
  escrow.write.attestTaxNotice([dealId, SELLER_TAX, BUYER_FEE, fakeDocument('thông báo thuế')], {
    account: taxOfficer,
  }),
);
await send(vnd.write.lock([seller, SELLER_TAX, bankRef(DEMO_BANK, 'LOCK-2')], { account: bank }));
await send(vnd.write.approve([escrow.address, SELLER_TAX], { account: seller }));
await send(escrow.write.payObligation([dealId], { account: seller }));
await send(escrow.write.payObligation([dealId], { account: buyer }));
await report('Bước 3. Công chứng, nộp thuế 60 triệu và lệ phí 15 triệu', tokenId);

// 4. Seizure arrives right before the approver signs: settlement is refused, nothing moves.
await send(
  escrow.write.submitRegistration(
    [dealId, fakeDocument('Giấy chứng nhận mới'), fakeDocument('hồ sơ mới'), []],
    {
      account: officer,
    },
  ),
);
const seizure = await registry.read.SEIZURE();
const seizureBasis = fakeDocument('quyết định kê biên');
await send(
  registry.write.setRestriction([tokenId, seizure, true, seizureBasis], { account: enforcer }),
);
const registryReference = fakeDocument('số vào sổ địa chính');
try {
  await escrow.simulate.approveAndSettle([dealId, registryReference], { account: approver });
  throw new Error('Quyết toán lẽ ra phải bị từ chối khi thửa đất đang bị kê biên');
} catch (error) {
  console.log(
    `\n  Quyết toán bị từ chối, lỗi hợp đồng: ${revertName(error, [...escrow.abi, ...registry.abi])}`,
  );
}
await report('Bước 4. Kê biên ngay trước khi ký duyệt: tiền và bản ghi giữ nguyên', tokenId);

// 5. Lift the seizure, then money and record change hands in one transaction.
await send(
  registry.write.setRestriction([tokenId, seizure, false, seizureBasis], { account: enforcer }),
);
await send(escrow.write.approveAndSettle([dealId, registryReference], { account: approver }));
await report('Bước 5. Gỡ kê biên, ký duyệt: tiền và bản ghi đổi chủ trong một giao dịch', tokenId);

const finalHolder = await registry.read.ownerOf([tokenId]);
const sellerBalance = await vnd.read.balanceOf([seller]);
if (finalHolder !== buyer || sellerBalance !== PRICE) {
  throw new Error('Kết quả demo sai: bên mua phải giữ bản ghi và bên bán nhận đủ 3 tỷ');
}
console.log('\nDemo hoàn tất. Bản mô phỏng học thuật. Không có giá trị pháp lý.');
