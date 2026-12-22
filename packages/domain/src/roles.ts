export type ContractName =
  'IdentityRegistry' | 'LandRegistry' | 'VNDSettlementToken' | 'LandEscrow';

export interface OnchainRole {
  contract: ContractName;
  /** Name of the `bytes32 public constant` in the contract, equal to keccak256 of this name. */
  role: string;
}

interface RoleDefinition {
  description: string;
  onchain: readonly OnchainRole[];
}

/**
 * The nine application roles (prompt 7.2) and the contract roles their wallets receive.
 * LAND_OFFICER also registers identities (DECISIONS D07). ESCROW_ROLE belongs to the
 * LandEscrow contract and DEFAULT_ADMIN_ROLE to the deployer, so no person role holds them.
 */
export const ROLES = {
  LAND_OFFICER: {
    description: 'Cán bộ văn phòng đăng ký đất đai: lập hồ sơ, định danh',
    onchain: [
      { contract: 'IdentityRegistry', role: 'IDENTITY_ROLE' },
      { contract: 'LandRegistry', role: 'OFFICER_ROLE' },
      { contract: 'LandEscrow', role: 'OFFICER_ROLE' },
    ],
  },
  LAND_APPROVER: {
    description: 'Người ký duyệt hồ sơ đăng ký',
    onchain: [
      { contract: 'LandRegistry', role: 'APPROVER_ROLE' },
      { contract: 'LandEscrow', role: 'APPROVER_ROLE' },
    ],
  },
  NOTARY: {
    description: 'Công chứng viên',
    onchain: [{ contract: 'LandEscrow', role: 'NOTARY_ROLE' }],
  },
  TAX_OFFICER: {
    description: 'Cán bộ thuế',
    onchain: [{ contract: 'LandEscrow', role: 'TAX_ROLE' }],
  },
  BANK_OPS: {
    description: 'Vận hành ngân hàng ký quỹ',
    onchain: [{ contract: 'VNDSettlementToken', role: 'BANK_ROLE' }],
  },
  ENFORCER: {
    description: 'Cơ quan thi hành án, cơ quan có thẩm quyền đặt hạn chế',
    onchain: [{ contract: 'LandRegistry', role: 'RESTRICTION_ROLE' }],
  },
  ARBITER: {
    description: 'Tòa án hoặc trọng tài giải quyết tranh chấp',
    onchain: [{ contract: 'LandEscrow', role: 'ARBITER_ROLE' }],
  },
  SYSTEM_ADMIN: { description: 'Quản trị ứng dụng', onchain: [] },
  AUDITOR: { description: 'Kiểm toán, chỉ đọc', onchain: [] },
} as const satisfies Record<string, RoleDefinition>;

export type RoleCode = keyof typeof ROLES;

export const ROLE_CODES = Object.keys(ROLES) as RoleCode[];
