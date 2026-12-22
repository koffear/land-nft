import type { ContractErrorName } from '@land/domain';

export interface Explanation {
  message: string;
  action: string;
}

/** One sentence and one next step for each custom error of the four contracts (prompt 11.2, W03). */
export const CONTRACT_ERROR_COPY: Record<ContractErrorName, Explanation> = {
  AlreadyProcessed: {
    message: 'Việc này đã được ghi nhận trước đó.',
    action: 'Tải lại trang để xem trạng thái mới nhất.',
  },
  BadState: {
    message: 'Giao dịch đã sang bước khác nên chưa làm được việc này.',
    action: 'Tải lại trang và làm theo bước đang hiện.',
  },
  Blocked: {
    message: 'Thửa đất đang bị ngăn chặn chuyển nhượng theo quyết định của cơ quan có thẩm quyền.',
    action: 'Chờ đến khi quyết định được gỡ, hoặc liên hệ cơ quan đã ra quyết định.',
  },
  ClosedLoop: {
    message:
      'Tiền ký quỹ chỉ chuyển được giữa ngân hàng và hệ thống ký quỹ, không chuyển giữa hai người.',
    action: 'Dùng các bước nộp tiền trong trang giao dịch.',
  },
  IdentityExists: {
    message: 'Người này đã được định danh trên hệ thống.',
    action: 'Không cần định danh lại; nếu mất ví, dùng chức năng khôi phục ví.',
  },
  InDeal: {
    message: 'Thửa đất này đang có người đặt cọc.',
    action: 'Bạn có thể thử lại sau khi giao dịch đó kết thúc.',
  },
  InvalidInput: {
    message: 'Thông tin gửi đi không hợp lệ, ví dụ số tiền vượt mức cho phép hoặc thiếu văn bản.',
    action: 'Kiểm tra lại các ô đã nhập rồi gửi lại.',
  },
  LandAlreadyRegistered: {
    message: 'Thửa đất này đã có bản ghi trên hệ thống.',
    action: 'Tra cứu theo mã thửa để xem bản ghi hiện có.',
  },
  MissingConsent: {
    message: 'Còn người cùng đứng tên chưa đồng ý bán.',
    action: 'Đề nghị những người cùng đứng tên vào trang giao dịch và bấm đồng ý.',
  },
  MortgageNotReleased: {
    message: 'Ngân hàng nhận thế chấp chưa cam kết giải chấp.',
    action: 'Đề nghị ngân hàng ghi cam kết giải chấp trước khi công chứng.',
  },
  NotFreelyTransferable: {
    message: 'Quyền sử dụng đất không chuyển được bằng cách gửi trực tiếp.',
    action: 'Chuyển nhượng phải đi qua giao dịch ký quỹ và đăng ký biến động.',
  },
  NotParty: {
    message: 'Bạn không phải một bên của việc này.',
    action: 'Kiểm tra lại tài khoản và ví đang dùng.',
  },
  NotVerified: {
    message: 'Ví này chưa được định danh hoặc đã hết hạn định danh.',
    action: 'Đề nghị cán bộ đất đai định danh lại trước khi tiếp tục.',
  },
  NotYet: {
    message: 'Chưa đến lúc làm việc này.',
    action: 'Chờ đến hạn ghi trong trang rồi thử lại.',
  },
  RefAlreadyUsed: {
    message: 'Mã lệnh ngân hàng này đã được dùng.',
    action: 'Tạo yêu cầu phong tỏa hoặc chi trả mới.',
  },
  SamePerson: {
    message: 'Người trình hồ sơ không được tự duyệt hồ sơ đó.',
    action: 'Chuyển hồ sơ cho một cán bộ ký duyệt khác.',
  },
  StaleProposal: {
    message: 'Hồ sơ này được lập trên bản ghi cũ, bản ghi đã thay đổi sau đó.',
    action: 'Lập hồ sơ mới theo bản ghi hiện tại.',
  },
  TermExpired: {
    message: 'Thời hạn sử dụng đất đã hết.',
    action: 'Làm thủ tục gia hạn trước khi chuyển nhượng.',
  },
  TermsMismatch: {
    message: 'Giá hoặc điều khoản không khớp với thỏa thuận đã ký.',
    action: 'Kiểm tra lại thỏa thuận và lập lại giao dịch nếu cần.',
  },
  TooLate: {
    message: 'Đã quá hạn cho việc này.',
    action: 'Xem các lựa chọn kết thúc giao dịch đang hiện trong trang.',
  },
  UnknownIdentity: {
    message: 'Không tìm thấy người này trên hệ thống định danh.',
    action: 'Đề nghị cán bộ đất đai định danh trước.',
  },
  WalletInUse: {
    message: 'Ví này đã gắn với một người khác.',
    action: 'Dùng một ví khác chưa từng gắn với ai.',
  },
};
