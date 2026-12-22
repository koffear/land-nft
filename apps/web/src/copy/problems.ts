import { CONTRACT_ERRORS, type ContractErrorName, type DomainErrorCode } from '@land/domain';
import { ApiError } from '../api/client.js';
import { CONTRACT_ERROR_COPY, type Explanation } from './contract-errors.js';

/** What to do about each API error code; the API's own title says what went wrong in that case. */
const NEXT_STEP: Record<DomainErrorCode | 'NETWORK' | 'HTTP_ERROR' | 'INTERNAL', string> = {
  UNAUTHENTICATED: 'Đăng nhập bằng VNeID rồi thử lại.',
  CSRF_MISMATCH: 'Tải lại trang rồi thử lại.',
  FORBIDDEN: 'Kiểm tra lại tài khoản đang dùng.',
  ROLE_REQUIRED: 'Việc này dành cho cán bộ được phân công; liên hệ quản trị nếu bạn cần quyền.',
  SAME_PERSON: 'Chuyển việc này cho một cán bộ khác.',
  NOT_FOUND: 'Kiểm tra lại đường dẫn hoặc mã đã nhập.',
  FEATURE_DISABLED: 'Chức năng này chưa bật trong bản mô phỏng.',
  INVALID_INPUT: 'Sửa các ô được đánh dấu rồi gửi lại.',
  INVALID_STATE: 'Tải lại trang để xem bước hiện tại.',
  CONFLICT: 'Tải lại trang: có thể việc này đã được làm.',
  IDEMPOTENCY_CONFLICT: 'Tải lại trang rồi thử lại.',
  WALLET_NOT_BOUND: 'Vào Tài khoản để gắn ví trước.',
  WALLET_MISMATCH: 'Dùng ví đã gắn với tài khoản, hoặc khôi phục ví nếu đã mất.',
  NOT_ELIGIBLE: 'Xem điều kiện chưa đạt ở trên và xử lý trước.',
  WARNING_NOT_ACKNOWLEDGED: 'Đọc cảnh báo và đánh dấu đã đọc trước khi tiếp tục.',
  ONCHAIN_ROLE_MISSING: 'Ví công vụ chưa được cấp quyền; liên hệ quản trị.',
  CONTRACT_REVERT: 'Kiểm tra lại thông tin rồi thử lại.',
  LEGAL_RULE_MISSING: 'Chưa có quy định áp dụng cho ngày hôm nay; báo quản trị.',
  RATE_LIMITED: 'Chờ một phút rồi thử lại.',
  GATEWAY_UNAVAILABLE: 'Hệ thống liên kết đang bận; thử lại sau ít phút.',
  SHARE_UNAVAILABLE: 'Đề nghị chủ đất tạo mã chia sẻ mới.',
  RETENTION_REQUIRED: 'Dữ liệu này phải lưu theo quy định nên không xóa được.',
  DOCUMENT_TAMPERED: 'Báo quản trị: tài liệu lưu trữ không còn khớp bản gốc.',
  NETWORK: 'Kiểm tra kết nối mạng rồi thử lại.',
  HTTP_ERROR: 'Thử lại sau ít phút.',
  INTERNAL: 'Thử lại sau ít phút; nếu vẫn lỗi, báo quản trị kèm mã yêu cầu.',
};

const isContractError = (name: string | undefined): name is ContractErrorName =>
  CONTRACT_ERRORS.some((candidate) => candidate === name);

/** Turns any thrown value into one sentence and one next step for the person. */
export function explain(error: unknown): Explanation {
  if (!(error instanceof ApiError)) {
    return {
      message: error instanceof Error ? error.message : 'Đã có lỗi.',
      action: NEXT_STEP.INTERNAL,
    };
  }
  const contractError = error.detail.error;
  if (error.code === 'CONTRACT_REVERT' && isContractError(contractError))
    return CONTRACT_ERROR_COPY[contractError];
  const action =
    Object.entries(NEXT_STEP).find(([code]) => code === error.code)?.[1] ?? NEXT_STEP.INTERNAL;
  return { message: error.message, action };
}
