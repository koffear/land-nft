import {
  type Deployment,
  LOCAL_ACCOUNT_INDEX,
  bankRef,
  certHash,
  documentHash,
  identityRegistryAbi,
  landEscrowAbi,
  landKey,
  landRegistryAbi,
  newIdentityId,
  newSalt,
  recordHash,
  registryRef,
  vndSettlementTokenAbi,
} from '@land/chain';
import type { DB } from '@land/db';
import { RESTRICTION_FLAGS } from '@land/domain';
import type { Kysely } from 'kysely';
import {
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
  getContract,
  keccak256,
  stringToBytes,
} from 'viem';

// The prompt's demo (section 14) driven from outside the app: each step does what the API would
// write first, then the on-chain calls. Ids and hashes are fixed per scenario so two databases
// fed the same steps must end up identical.

const PRICE = 3_000_000_000n;
const DEPOSIT = 300_000_000n;
const SELLER_TAX = 60_000_000n;
const BUYER_FEE = 15_000_000n;
const DAY = 86_400n;
const FUND_DAYS = 7n;
const NOTARIZE_DAYS = 30n;
const IDENTITY_DAYS = 365n;
const SECONDS_TO_MS = 1000;
export const LAND_CODE = 'DEMO-0001';

export interface Step {
  name: string;
  app?: (db: Kysely<DB>) => Promise<void>;
  chain: () => Promise<void>;
}

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const bytes = (hex: Hex) => Buffer.from(hex.slice(2), 'hex');
/** Stand-in ciphertext and HMACs: fixed per label so two runs write the same bytes. */
const opaque = (label: string) => bytes(keccak256(stringToBytes(label)));

const ID = {
  landOffice: uuid(1),
  notaryOrg: uuid(2),
  taxOrg: uuid(3),
  bank: uuid(4),
  enforcement: uuid(5),
  officer: uuid(10),
  approver: uuid(11),
  notary: uuid(12),
  taxOfficer: uuid(13),
  bankOps: uuid(14),
  enforcer: uuid(15),
  sellerUser: uuid(16),
  buyerUser: uuid(17),
  seller: uuid(20),
  buyer: uuid(21),
  parcel: uuid(30),
  certificate: uuid(31),
  newCertificate: uuid(32),
  change: uuid(33),
  deal: uuid(40),
  buyerLock: uuid(41),
  sellerLock: uuid(42),
  notarization: uuid(43),
  pit: uuid(44),
  fee: uuid(45),
  registration: uuid(46),
  seizure: uuid(47),
} as const;

interface Doc {
  id: string;
  salt: Hex;
  hash: Hex;
}

function makeDocs() {
  let next = 100;
  const make = (label: string): Doc => {
    const salt = newSalt();
    return {
      id: uuid(next++),
      salt,
      hash: documentHash(salt, stringToBytes(`Tài liệu mô phỏng: ${label}`)),
    };
  };
  return {
    mintBasis: make('căn cứ cấp bản ghi'),
    terms: make('thỏa thuận đặt cọc'),
    notarized: make('hợp đồng công chứng'),
    taxNotice: make('thông báo thuế'),
    seizureBasis: make('quyết định kê biên'),
    liftBasis: make('quyết định gỡ kê biên'),
  };
}

export function createDemoScenario(
  deployment: Deployment,
  publicClient: PublicClient,
  walletClient: WalletClient,
  accounts: readonly Address[],
  startTime: bigint,
) {
  const at = (index: number): Address => {
    const account = accounts[index];
    if (account === undefined) throw new Error(`Thiếu tài khoản Hardhat số ${index}`);
    return account;
  };
  const i = LOCAL_ACCOUNT_INDEX;
  const actor = {
    officer: at(i.landOfficer),
    approver: at(i.landApprover),
    notary: at(i.notary),
    taxOfficer: at(i.taxOfficer),
    bank: at(i.escrowBank),
    enforcer: at(i.restrictionAuthority),
    seller: at(i.seller),
    buyer: at(i.buyer),
    treasury: at(i.treasury),
  };
  const client = { public: publicClient, wallet: walletClient };
  const identity = getContract({
    address: deployment.contracts.IdentityRegistry,
    abi: identityRegistryAbi,
    client,
  });
  const registry = getContract({
    address: deployment.contracts.LandRegistry,
    abi: landRegistryAbi,
    client,
  });
  const vnd = getContract({
    address: deployment.contracts.VNDSettlementToken,
    abi: vndSettlementTokenAbi,
    client,
  });
  const escrow = getContract({
    address: deployment.contracts.LandEscrow,
    abi: landEscrowAbi,
    client,
  });
  const send = async (transaction: Promise<Hex>) => {
    const receipt = await publicClient.waitForTransactionReceipt({ hash: await transaction });
    if (receipt.status !== 'success')
      throw new Error(`Giao dịch ${receipt.transactionHash} thất bại`);
    return receipt;
  };

  const docs = makeDocs();
  const identities = { seller: newIdentityId(), buyer: newIdentityId() };
  const parcelSalt = newSalt();
  const parcelRecord = { area_m2: '120.00', land_code: LAND_CODE, land_use_code: 'ODT' };
  const certSalt = newSalt();
  const newCertSalt = newSalt();
  const certificateHash = certHash(certSalt, { land_code: LAND_CODE, serial: 'DEMO-GCN-0001' });
  const newCertificateHash = certHash(newCertSalt, {
    land_code: LAND_CODE,
    serial: 'DEMO-GCN-0002',
  });
  const record = recordHash(parcelSalt, parcelRecord);
  const fundBy = startTime + FUND_DAYS * DAY;
  const notarizeBy = startTime + NOTARIZE_DAYS * DAY;
  const registeredAt = new Date(Number(startTime) * SECONDS_TO_MS);
  const registrySalt = newSalt();
  const cadastralEntryNo = 'DEMO-SO-0001';
  const registryReference = registryRef(registrySalt, cadastralEntryNo, registeredAt);
  const ref = (name: string) => ({ name, onchain: bankRef(ID.bank, name) });
  const refs = {
    buyerLock: ref('LOCK-1'),
    sellerLock: ref('LOCK-2'),
    seller: ref('PAY-1'),
    pit: ref('PAY-2'),
    fee: ref('PAY-3'),
  };
  const dealId = 1n;
  const tokenId = 1n;

  async function insertWorld(db: Kysely<DB>): Promise<void> {
    await db
      .insertInto('organizations')
      .values([
        { id: ID.landOffice, kind: 'LAND_OFFICE', name: 'Văn phòng đăng ký đất đai mẫu' },
        { id: ID.notaryOrg, kind: 'NOTARY', name: 'Văn phòng công chứng mẫu' },
        { id: ID.taxOrg, kind: 'TAX', name: 'Chi cục thuế mẫu' },
        { id: ID.bank, kind: 'BANK', name: 'Ngân hàng mẫu' },
        { id: ID.enforcement, kind: 'COURT_ENFORCEMENT', name: 'Chi cục thi hành án mẫu' },
      ])
      .execute();
    const staff = [
      { id: ID.officer, org: ID.landOffice, address: actor.officer },
      { id: ID.approver, org: ID.landOffice, address: actor.approver },
      { id: ID.notary, org: ID.notaryOrg, address: actor.notary },
      { id: ID.taxOfficer, org: ID.taxOrg, address: actor.taxOfficer },
      { id: ID.bankOps, org: ID.bank, address: actor.bank },
      { id: ID.enforcer, org: ID.enforcement, address: actor.enforcer },
    ];
    await db
      .insertInto('users')
      .values([
        ...staff.map(({ id }) => ({
          id,
          display_name: `Cán bộ mẫu ${id.slice(-2)}`,
          status: 'ACTIVE' as const,
        })),
        { id: ID.sellerUser, display_name: 'Nguyễn Văn Mẫu', status: 'ACTIVE' },
        { id: ID.buyerUser, display_name: 'Trần Thị Mẫu', status: 'ACTIVE' },
      ])
      .execute();
    await db
      .insertInto('parties')
      .values(
        [
          { id: ID.seller, user: ID.sellerUser, identity: identities.seller },
          { id: ID.buyer, user: ID.buyerUser, identity: identities.buyer },
        ].map(({ id, user, identity: identityId }) => ({
          id,
          user_id: user,
          kind: 'CITIZEN' as const,
          identity_ref: bytes(identityId),
          full_name_enc: opaque(`full_name:${id}`),
          id_number_enc: opaque(`id_number:${id}`),
          id_number_hmac: opaque(`id_hmac:${id}`),
          can_receive_land: true,
        })),
      )
      .execute();
    await db
      .insertInto('wallets')
      .values([
        ...staff.map(({ id, org, address }) => ({
          organization_id: org,
          staff_user_id: id,
          address: address.toLowerCase(),
          custody: 'HSM' as const,
        })),
        { party_id: ID.seller, address: actor.seller.toLowerCase(), custody: 'SELF' },
        { party_id: ID.buyer, address: actor.buyer.toLowerCase(), custody: 'SELF' },
      ])
      .execute();
    await db
      .insertInto('documents')
      .values(
        Object.values(docs).map((doc) => ({
          id: doc.id,
          kind: 'DEMO',
          storage_uri: `ipfs://demo/${doc.id}`,
          content_hash: bytes(doc.hash),
          salt: bytes(doc.salt),
          mime: 'application/pdf',
          size_bytes: 1024,
          contains_personal_data: false,
          uploaded_by: ID.officer,
        })),
      )
      .execute();
    await db
      .insertInto('parcels')
      .values({
        id: ID.parcel,
        land_code: LAND_CODE,
        province_code: '01',
        commune_code: '00001',
        map_sheet_no: '1',
        parcel_no: '1',
        area_m2: parcelRecord.area_m2,
        land_use_code: parcelRecord.land_use_code,
        record_salt: bytes(parcelSalt),
      })
      .execute();
    await db
      .insertInto('certificates')
      .values(
        [
          {
            id: ID.certificate,
            cert: certificateHash,
            salt: certSalt,
            current: true,
            no: 'DEMO-GCN-0001',
          },
          {
            id: ID.newCertificate,
            cert: newCertificateHash,
            salt: newCertSalt,
            current: false,
            no: 'DEMO-GCN-0002',
          },
        ].map(({ id, cert, salt, current, no }) => ({
          id,
          parcel_id: ID.parcel,
          serial_enc: opaque(`serial:${id}`),
          serial_hmac: opaque(`serial_hmac:${id}`),
          registry_no: no,
          issued_on: '2026-01-01',
          issued_by: ID.landOffice,
          cert_hash: bytes(cert),
          salt: bytes(salt),
          is_current: current,
        })),
      )
      .execute();
    await db
      .insertInto('change_requests')
      .values({
        id: ID.change,
        kind: 'MINT',
        parcel_id: ID.parcel,
        to_party_id: ID.seller,
        payload: {
          holding: { form: 'SOLE', holders: [{ partyId: ID.seller, representative: true }] },
        },
        legal_basis_doc: docs.mintBasis.id,
        status: 'SUBMITTED',
        proposer_id: ID.officer,
      })
      .execute();
  }

  const steps: Step[] = [
    {
      name: 'Định danh hai bên, cán bộ lập và người khác duyệt bản ghi',
      app: insertWorld,
      chain: async () => {
        const validUntil = startTime + IDENTITY_DAYS * DAY;
        await send(
          identity.write.register([identities.seller, actor.seller, validUntil, true], {
            account: actor.officer,
            chain: null,
          }),
        );
        await send(
          identity.write.register([identities.buyer, actor.buyer, validUntil, true], {
            account: actor.officer,
            chain: null,
          }),
        );
        await send(
          registry.write.propose(
            [
              {
                kind: 0,
                tokenId: 0n,
                to: actor.seller,
                landKey: landKey(LAND_CODE),
                certHash: certificateHash,
                recordHash: record,
                termEnd: 0n,
                coHolders: [],
                legalBasisHash: docs.mintBasis.hash,
              },
            ],
            { account: actor.officer, chain: null },
          ),
        );
        await send(registry.write.approveChange([1n], { account: actor.approver, chain: null }));
      },
    },
    {
      name: 'Đặt cọc và nộp đủ 3 tỷ vào ký quỹ',
      app: async (db) => {
        await db
          .insertInto('deals')
          .values({
            id: ID.deal,
            parcel_id: ID.parcel,
            price: PRICE.toString(),
            deposit: DEPOSIT.toString(),
            fund_by: new Date(Number(fundBy) * SECONDS_TO_MS),
            notarize_by: new Date(Number(notarizeBy) * SECONDS_TO_MS),
            terms_doc: docs.terms.id,
            terms_hash: bytes(docs.terms.hash),
            buyer_form: 'SOLE',
            created_by: ID.sellerUser,
          })
          .execute();
        await db
          .insertInto('deal_parties')
          .values([
            { deal_id: ID.deal, party_id: ID.seller, role: 'SELLER' },
            { deal_id: ID.deal, party_id: ID.buyer, role: 'BUYER' },
          ])
          .execute();
        await db
          .insertInto('bank_locks')
          .values(
            [
              {
                id: ID.buyerLock,
                party: ID.buyer,
                purpose: 'BALANCE' as const,
                amount: PRICE + BUYER_FEE,
                ref: refs.buyerLock,
              },
              {
                id: ID.sellerLock,
                party: ID.seller,
                purpose: 'SELLER_TAX' as const,
                amount: SELLER_TAX,
                ref: refs.sellerLock,
              },
            ].map(({ id, party, purpose, amount, ref: lockRef }) => ({
              id,
              deal_id: ID.deal,
              bank_org_id: ID.bank,
              party_id: party,
              purpose,
              amount: amount.toString(),
              bank_ref: lockRef.name,
              account_enc: opaque(`account:${id}`),
            })),
          )
          .execute();
      },
      chain: async () => {
        await send(
          vnd.write.lock([actor.buyer, PRICE + BUYER_FEE, refs.buyerLock.onchain], {
            account: actor.bank,
            chain: null,
          }),
        );
        await send(
          vnd.write.approve([escrow.address, PRICE + BUYER_FEE], {
            account: actor.buyer,
            chain: null,
          }),
        );
        await send(
          escrow.write.createDeal(
            [tokenId, actor.buyer, PRICE, DEPOSIT, fundBy, notarizeBy, docs.terms.hash],
            {
              account: actor.seller,
              chain: null,
            },
          ),
        );
        await send(
          escrow.write.placeDeposit([dealId, PRICE, docs.terms.hash], {
            account: actor.buyer,
            chain: null,
          }),
        );
        await send(escrow.write.fundBalance([dealId], { account: actor.buyer, chain: null }));
      },
    },
    {
      name: 'Công chứng, mỗi bên nộp phần thuế của mình',
      app: async (db) => {
        await db
          .insertInto('notarizations')
          .values({
            id: ID.notarization,
            deal_id: ID.deal,
            notary_org_id: ID.notaryOrg,
            notary_user_id: ID.notary,
            kind: 'TRANSFER_CONTRACT',
            notarial_no: 'DEMO-CC-0001',
            form: 'PAPER',
            document_id: docs.notarized.id,
            notarized_at: registeredAt,
          })
          .execute();
        await db
          .insertInto('tax_notices')
          .values(
            [
              {
                id: ID.pit,
                obligation: 'PIT' as const,
                payer: 'SELLER' as const,
                amount: SELLER_TAX,
              },
              {
                id: ID.fee,
                obligation: 'REGISTRATION_FEE' as const,
                payer: 'BUYER' as const,
                amount: BUYER_FEE,
              },
            ].map(({ id, obligation, payer, amount }) => ({
              id,
              deal_id: ID.deal,
              tax_org_id: ID.taxOrg,
              obligation,
              payer_role: payer,
              amount: amount.toString(),
              notice_no: 'DEMO-TB-0001',
              document_id: docs.taxNotice.id,
              due_date: '2027-01-31',
            })),
          )
          .execute();
      },
      chain: async () => {
        await send(
          escrow.write.attestNotarized([dealId, docs.notarized.hash], {
            account: actor.notary,
            chain: null,
          }),
        );
        await send(
          escrow.write.attestTaxNotice([dealId, SELLER_TAX, BUYER_FEE, docs.taxNotice.hash], {
            account: actor.taxOfficer,
            chain: null,
          }),
        );
        await send(
          vnd.write.lock([actor.seller, SELLER_TAX, refs.sellerLock.onchain], {
            account: actor.bank,
            chain: null,
          }),
        );
        await send(
          vnd.write.approve([escrow.address, SELLER_TAX], { account: actor.seller, chain: null }),
        );
        await send(escrow.write.payObligation([dealId], { account: actor.seller, chain: null }));
        await send(escrow.write.payObligation([dealId], { account: actor.buyer, chain: null }));
      },
    },
    {
      name: 'Trình hồ sơ đăng ký, kê biên ngay trước khi ký duyệt',
      app: async (db) => {
        await db
          .insertInto('registrations')
          .values({
            id: ID.registration,
            deal_id: ID.deal,
            land_office_id: ID.landOffice,
            dossier_no: 'DEMO-HS-0001',
            submitted_at: registeredAt,
            officer_id: ID.officer,
            new_certificate_id: ID.newCertificate,
          })
          .execute();
        await db
          .insertInto('restrictions')
          .values({
            id: ID.seizure,
            parcel_id: ID.parcel,
            kind: 'SEIZURE',
            basis_no: 'DEMO-KB-0001',
            basis_doc: docs.seizureBasis.id,
            issued_by: ID.enforcement,
            imposed_at: registeredAt,
            imposed_by: ID.enforcer,
          })
          .execute();
      },
      chain: async () => {
        await send(
          escrow.write.submitRegistration([dealId, newCertificateHash, record, []], {
            account: actor.officer,
            chain: null,
          }),
        );
        await send(
          registry.write.setRestriction(
            [tokenId, RESTRICTION_FLAGS.SEIZURE, true, docs.seizureBasis.hash],
            {
              account: actor.enforcer,
              chain: null,
            },
          ),
        );
      },
    },
    {
      name: 'Gỡ kê biên, ghi sổ rồi ký quyết toán trong một giao dịch',
      app: async (db) => {
        await db
          .updateTable('restrictions')
          .set({ lift_requested_doc: docs.liftBasis.id, lift_requested_by: ID.enforcer })
          .where('id', '=', ID.seizure)
          .execute();
        await db
          .updateTable('registrations')
          .set({
            result: 'REGISTERED',
            approver_id: ID.approver,
            cadastral_entry_no: cadastralEntryNo,
            registered_at: registeredAt,
            registry_ref: bytes(registryReference),
            registry_ref_salt: bytes(registrySalt),
          })
          .where('id', '=', ID.registration)
          .execute();
      },
      chain: async () => {
        await send(
          registry.write.setRestriction(
            [tokenId, RESTRICTION_FLAGS.SEIZURE, false, docs.liftBasis.hash],
            {
              account: actor.enforcer,
              chain: null,
            },
          ),
        );
        await send(
          escrow.write.approveAndSettle([dealId, registryReference], {
            account: actor.approver,
            chain: null,
          }),
        );
      },
    },
    {
      name: 'Ngân hàng chi trả cho bên bán và kho bạc',
      app: async (db) => {
        await db
          .updateTable('payouts')
          .set({ bank_ref: refs.seller.name, status: 'SENT' })
          .where('deal_id', '=', ID.deal)
          .where('beneficiary', '=', 'SELLER')
          .execute();
        for (const [noticeId, name] of [
          [ID.pit, refs.pit.name],
          [ID.fee, refs.fee.name],
        ] as const) {
          await db
            .updateTable('payouts')
            .set({ bank_ref: name, status: 'SENT' })
            .where('tax_notice_id', '=', noticeId)
            .execute();
        }
      },
      chain: async () => {
        await send(
          vnd.write.payout([actor.seller, PRICE, refs.seller.onchain], {
            account: actor.bank,
            chain: null,
          }),
        );
        await send(
          vnd.write.payout([actor.treasury, SELLER_TAX, refs.pit.onchain], {
            account: actor.bank,
            chain: null,
          }),
        );
        await send(
          vnd.write.payout([actor.treasury, BUYER_FEE, refs.fee.onchain], {
            account: actor.bank,
            chain: null,
          }),
        );
      },
    },
  ];

  return { steps, ID, actor, identity, amounts: { PRICE, SELLER_TAX, BUYER_FEE } };
}
