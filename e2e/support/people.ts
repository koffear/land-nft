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

/** Hardhat accounts of the public development mnemonic: 9 seller, 11 buyer, 1 land officer, 14 spare for recovery. */
export const WALLET = {
  seller: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
  buyer: '0x71bE63f3384f5fb98995898A86B02Fb2426c5788',
  landOfficer: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  recovery: '0xdF3e18d64BC6A983f673Ab319CCaE4f1a57C7097',
} as const;
