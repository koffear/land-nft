/** Display names of the mock VNeID sample people (apps/mock-gateway sample-data.ts). */
export const PEOPLE = {
  seller: 'Nguyễn Văn Mẫu',
  coHolder: 'Lê Thị Mẫu',
  buyer: 'Trần Thị Mẫu',
  heir: 'Phạm Văn Mẫu',
  landOfficer: 'Cán bộ Thụ lý Mẫu',
  landApprover: 'Cán bộ Ký duyệt Mẫu',
  notary: 'Công chứng viên Mẫu',
  taxOfficer: 'Cán bộ Thuế Mẫu',
  mortgageBank: 'Nhân viên Ngân hàng Thế chấp Mẫu',
  enforcer: 'Chấp hành viên Mẫu',
  auditor: 'Kiểm toán viên Mẫu',
} as const;

/** Hardhat accounts 11 (buyer) and 9 (seller) of the public development mnemonic. */
export const WALLET = {
  seller: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
  buyer: '0x71bE63f3384f5fb98995898A86B02Fb2426c5788',
} as const;
