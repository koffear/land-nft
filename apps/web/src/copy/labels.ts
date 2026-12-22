import type { DealState, RestrictionKind } from '@land/domain';
import type { Recovery } from '../api/responses.js';
import type { Tone } from '../ui/tone.js';

/** Plain words for each deal state, as a person following the deal would say it. */
export const DEAL_STATE_LABEL: Record<DealState, string> = {
  DRAFT: 'Đang soạn',
  CREATED: 'Chờ đặt cọc',
  DEPOSITED: 'Đã đặt cọc',
  FUNDED: 'Đã nộp đủ tiền',
  NOTARIZED: 'Đã công chứng',
  TAX_NOTICED: 'Chờ nộp thuế, lệ phí',
  TAX_PAID: 'Đã nộp thuế, lệ phí',
  REGISTERING: 'Đang đăng ký sang tên',
  SETTLED: 'Đã sang tên và chi trả',
  REFUNDED: 'Đã kết thúc, tiền đã trả lại',
  DISPUTED: 'Đang tranh chấp',
};

/** The usual order of a sale, for the progress list on the tracking page. */
export const DEAL_PATH: readonly DealState[] = [
  'CREATED',
  'DEPOSITED',
  'FUNDED',
  'NOTARIZED',
  'TAX_NOTICED',
  'TAX_PAID',
  'REGISTERING',
  'SETTLED',
];

export const RESTRICTION_LABEL: Record<RestrictionKind, string> = {
  DISPUTE: 'Đang có tranh chấp',
  SEIZURE: 'Đang bị kê biên',
  INJUNCTION: 'Đang bị ngăn chặn',
  RECOVERY_DECISION: 'Có quyết định thu hồi đất',
  MORTGAGE: 'Đang thế chấp',
  INFO_PLANNING: 'Nằm trong quy hoạch',
  INFO_RECOVERY_NOTICE: 'Có thông báo thu hồi đất',
};

export const PARTY_ROLE_LABEL: Record<string, string> = {
  SELLER: 'Bên bán',
  BUYER: 'Bên mua',
  CO_HOLDER: 'Người cùng đứng tên',
  CO_BUYER: 'Người cùng mua',
  MORTGAGEE: 'Ngân hàng nhận thế chấp',
  NOTARY: 'Công chứng viên',
  TAX_OFFICER: 'Cơ quan thuế',
  LAND_OFFICER: 'Cán bộ đất đai',
  LAND_APPROVER: 'Người ký duyệt',
  ARBITER: 'Trọng tài hoặc tòa án',
};

export const BENEFICIARY_LABEL: Record<string, string> = {
  SELLER: 'Bên bán nhận',
  LENDER: 'Ngân hàng thu nợ',
  TREASURY: 'Nộp ngân sách',
  BUYER_REFUND: 'Trả lại bên mua',
};

export const LOCK_PURPOSE_LABEL: Record<string, string> = {
  DEPOSIT: 'Tiền cọc',
  BALANCE: 'Tiền mua đất',
  SELLER_TAX: 'Thuế thu nhập cá nhân',
  BUYER_FEE: 'Lệ phí trước bạ',
};

export const MONEY_STATUS_LABEL: Record<string, string> = {
  REQUESTED: 'Đã gửi yêu cầu',
  LOCKED: 'Ngân hàng đã phong tỏa',
  RELEASED: 'Đã giải tỏa',
  FAILED: 'Không thực hiện được',
  PENDING: 'Chờ gửi ngân hàng',
  SENT: 'Ngân hàng đang chuyển',
  CONFIRMED: 'Đã chuyển xong',
};

export const OBLIGATION_LABEL: Record<string, string> = {
  PIT: 'Thuế thu nhập cá nhân',
  REGISTRATION_FEE: 'Lệ phí trước bạ',
};

export const LAND_USE_LABEL: Record<string, string> = {
  ODT: 'Đất ở tại đô thị',
  ONT: 'Đất ở tại nông thôn',
  CLN: 'Đất trồng cây lâu năm',
};

export const CHANGE_KIND_LABEL: Record<string, string> = {
  MINT: 'Cấp bản ghi lần đầu',
  UPDATE_RECORD: 'Cập nhật thông tin thửa',
  TRANSFER_NON_SALE: 'Chuyển quyền không qua mua bán',
  WALLET_RECOVERY: 'Khôi phục ví',
  RETIRE: 'Chấm dứt bản ghi',
};

export const CHANGE_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Đang soạn',
  SUBMITTED: 'Chờ ký duyệt',
  ONCHAIN_CONFIRMED: 'Đã duyệt',
  REJECTED: 'Bị từ chối',
};

export const RECOVERY_STATUS: Record<Recovery['status'], { tone: Tone; label: string }> = {
  WAITING: { tone: 'waiting', label: 'Đang trong thời gian chờ phản đối' },
  READY: { tone: 'info', label: 'Hết thời gian chờ, chờ cán bộ xác nhận' },
  OBJECTED: { tone: 'danger', label: 'Đã bị phản đối' },
  COMPLETED: { tone: 'ok', label: 'Đã thay ví' },
  CANCELLED: { tone: 'info', label: 'Đã hủy' },
};
