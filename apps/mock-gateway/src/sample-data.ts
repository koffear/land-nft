// Made-up people and parcels: names end in "Mẫu" and codes start with DEMO so nobody mistakes
// them for real records (prompt section 14). Nothing here comes from the Word file.

export interface SampleCitizen {
  id: string;
  idNumber: string;
  fullName: string;
  dateOfBirth: string;
  address: string;
}

export const SAMPLE_CITIZENS: readonly SampleCitizen[] = [
  {
    id: 'seller',
    idNumber: 'DEMO000000001',
    fullName: 'Nguyễn Văn Mẫu',
    dateOfBirth: '1980-01-01',
    address: 'Số 1 Đường Mẫu, Phường Mẫu',
  },
  {
    id: 'co-holder',
    idNumber: 'DEMO000000002',
    fullName: 'Lê Thị Mẫu',
    dateOfBirth: '1982-02-02',
    address: 'Số 1 Đường Mẫu, Phường Mẫu',
  },
  {
    id: 'buyer',
    idNumber: 'DEMO000000003',
    fullName: 'Trần Thị Mẫu',
    dateOfBirth: '1990-03-03',
    address: 'Số 2 Đường Mẫu, Phường Mẫu',
  },
  {
    id: 'heir',
    idNumber: 'DEMO000000004',
    fullName: 'Phạm Văn Mẫu',
    dateOfBirth: '2000-04-04',
    address: 'Số 3 Đường Mẫu, Phường Mẫu',
  },
  {
    id: 'officer-free',
    idNumber: 'DEMO000000005',
    fullName: 'Hoàng Thị Mẫu',
    dateOfBirth: '1975-05-05',
    address: 'Số 4 Đường Mẫu, Phường Mẫu',
  },
  // Officers sign in through the same VNeID; their roles come from staff_assignments, not from here.
  {
    id: 'land-officer',
    idNumber: 'DEMO000000011',
    fullName: 'Cán bộ Thụ lý Mẫu',
    dateOfBirth: '1985-06-11',
    address: 'Trụ sở Mẫu số 11',
  },
  {
    id: 'land-approver',
    idNumber: 'DEMO000000012',
    fullName: 'Cán bộ Ký duyệt Mẫu',
    dateOfBirth: '1985-06-12',
    address: 'Trụ sở Mẫu số 12',
  },
  {
    id: 'notary',
    idNumber: 'DEMO000000013',
    fullName: 'Công chứng viên Mẫu',
    dateOfBirth: '1985-06-13',
    address: 'Trụ sở Mẫu số 13',
  },
  {
    id: 'tax-officer',
    idNumber: 'DEMO000000014',
    fullName: 'Cán bộ Thuế Mẫu',
    dateOfBirth: '1985-06-14',
    address: 'Trụ sở Mẫu số 14',
  },
  {
    id: 'escrow-bank',
    idNumber: 'DEMO000000015',
    fullName: 'Nhân viên Ngân hàng Ký quỹ Mẫu',
    dateOfBirth: '1985-06-15',
    address: 'Trụ sở Mẫu số 15',
  },
  {
    id: 'mortgage-bank',
    idNumber: 'DEMO000000016',
    fullName: 'Nhân viên Ngân hàng Thế chấp Mẫu',
    dateOfBirth: '1985-06-16',
    address: 'Trụ sở Mẫu số 16',
  },
  {
    id: 'enforcer',
    idNumber: 'DEMO000000017',
    fullName: 'Chấp hành viên Mẫu',
    dateOfBirth: '1985-06-17',
    address: 'Trụ sở Mẫu số 17',
  },
  {
    id: 'arbiter',
    idNumber: 'DEMO000000018',
    fullName: 'Trọng tài viên Mẫu',
    dateOfBirth: '1985-06-18',
    address: 'Trụ sở Mẫu số 18',
  },
  {
    id: 'admin',
    idNumber: 'DEMO000000019',
    fullName: 'Quản trị viên Mẫu',
    dateOfBirth: '1985-06-19',
    address: 'Trụ sở Mẫu số 19',
  },
  {
    id: 'auditor',
    idNumber: 'DEMO000000020',
    fullName: 'Kiểm toán viên Mẫu',
    dateOfBirth: '1985-06-20',
    address: 'Trụ sở Mẫu số 20',
  },
];

export interface SampleParcel {
  landCode: string;
  provinceCode: string;
  communeCode: string;
  mapSheetNo: string;
  parcelNo: string;
  areaM2: string;
  landUseCode: string;
  termEnd: string | null;
  holding: { form: 'SOLE' | 'JOINT'; holderIdNumbers: readonly string[] };
  certificate: { serial: string; registryNo: string; issuedOn: string };
  /** What the demo seed adds on top through the competent authority, not part of the LIS record. */
  note: string;
}

const parcel = (index: number, holderIdNumbers: readonly string[], note: string): SampleParcel => ({
  landCode: `DEMO-000${index}`,
  provinceCode: '01',
  communeCode: '00001',
  mapSheetNo: String(index),
  parcelNo: String(10 + index),
  areaM2: `${100 + index * 10}.00`,
  landUseCode: 'ODT',
  termEnd: null,
  holding: { form: holderIdNumbers.length > 1 ? 'JOINT' : 'SOLE', holderIdNumbers },
  certificate: {
    serial: `DEMO-GCN-000${index}`,
    registryNo: `DEMO-VS-000${index}`,
    issuedOn: '2020-01-01',
  },
  note,
});

export const SAMPLE_PARCELS: readonly SampleParcel[] = [
  parcel(1, ['DEMO000000001'], 'Bình thường'),
  parcel(2, ['DEMO000000001', 'DEMO000000002'], 'Hai người cùng sử dụng'),
  parcel(3, ['DEMO000000001'], 'Đang thế chấp'),
  parcel(4, ['DEMO000000001'], 'Thuộc quy hoạch'),
  parcel(5, ['DEMO000000004'], 'Đang bị kê biên'),
];
