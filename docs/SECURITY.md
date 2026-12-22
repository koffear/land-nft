# Bảo mật

## Mười quy tắc và test bảo vệ

Mỗi quy tắc ở mục 3 của prompt có ít nhất một test đỏ lên khi quy tắc bị phá.

| #   | Quy tắc                                                                         | Test                                                                                                                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Chỉ indexer đổi `deals.state`, `holdings`, `parcels.token_id`, `record_version` | `packages/db/tests/constraints/app-roles.test.ts` ("refuses API writes to deals.state, holdings, parcels.token_id and record_version"); `packages/db/tests/constraints/deals.test.ts` ("changes state only inside an indexed chain transaction")                                                                                               |
| 2   | Quyết toán chỉ ở bước ký duyệt đăng ký                                          | `packages/db/tests/constraints/deals.test.ts` ("settles only after the registration is REGISTERED"); `contracts/test/LandEscrowGuards.t.sol` (`test_StepsCannotBeSkipped`, `test_CannotSettleTwice`); `contracts/test/EscrowInvariants.t.sol`                                                                                                  |
| 3   | Không có hàm admin chuyển NFT, rút tiền ký quỹ, bỏ qua công chứng hay thuế      | `packages/chain/test/write-surface.test.ts` (danh sách đóng các hàm ghi của bốn hợp đồng); `contracts/test/AccessControl.t.sol` (admin bị từ chối ở mọi hàm có vai trò); `contracts/test/LandRegistry.t.sol` (`test_StandardTransfersAreBlocked`)                                                                                              |
| 4   | Thửa thuộc quy hoạch chỉ cảnh báo, bên mua xác nhận đã đọc                      | `apps/api/test/exits.test.ts` ("takes no deposit until the buyer confirms reading the notice"); `packages/db/tests/constraints/deals.test.ts` ("refuses a parcel with an open blocking restriction, but not a planning warning"); `e2e/tests/4-seizure.spec.ts` (kịch bản 6 đặt cọc trên `DEMO-0004`)                                          |
| 5   | Số thuế lấy từ thông báo thuế; số ước tính ghi rõ là ước tính                   | `apps/web/test/amounts.test.ts` ("takes tax amounts from the notice, never from an estimate"); `apps/web/test/deal-tracker.test.tsx` ("labels a pre-notice tax figure as an estimate"); `apps/api/test/sale.test.ts` ("records the notarized contract and the tax notice amounts")                                                             |
| 6   | Không có dữ liệu cá nhân trên chuỗi, URL, nhật ký, lỗi, API công khai           | `apps/api/test/sale.test.ts` ("shows the record without names, wallets, prices or restriction kinds"); `apps/api/test/records.test.ts` ("hides the full record from anyone but holders and staff"); `packages/chain/test/hashing.test.ts`; `e2e/tests/8-public.spec.ts`                                                                        |
| 7   | Người lập khác người duyệt, ở API, CSDL và hợp đồng                             | `apps/api/test/sale.test.ts` (`SAME_PERSON`); `packages/db/tests/constraints/deals.test.ts` ("rejects a registration approved by the officer who submitted it"); `contracts/test/LandRegistry.t.sol`, `contracts/test/LandEscrowGuards.t.sol` (`SamePerson`); `apps/web/test/change-page.test.tsx`; `e2e/tests/4-seizure.spec.ts` (kịch bản 6) |
| 8   | Backend không giữ khóa của người dùng hay cán bộ, trừ khóa ngân hàng mô phỏng   | `tools/test/no-backend-keys.test.ts`                                                                                                                                                                                                                                                                                                           |
| 9   | Tham số pháp lý nằm trong `legal_rules`, chọn theo ngày                         | `packages/domain/test/legal-rule.test.ts` ("switches rules exactly at the boundary day", "fails instead of guessing when no rule is in force"); `packages/db/tests/constraints/compliance.test.ts` ("rejects overlapping periods for one code"); `apps/mock-gateway/test/gateway.test.ts` ("tính thuế theo quy tắc truyền vào")                |
| 10  | Mỗi lần đọc dữ liệu cá nhân ghi `audit_logs` kèm mục đích                       | `apps/api/test/admin.test.ts` ("records each read of personal data with its purpose"); `packages/db/tests/constraints/compliance.test.ts` ("refuses to change or delete audit logs", "chains each audit row to the previous one")                                                                                                              |

## Slither

`pnpm slither` chạy Slither 0.11.6 trên bốn hợp đồng với cùng thiết lập trình biên dịch như Hardhat (solc 0.8.39, EVM osaka, optimizer 200). Lệnh báo lỗi khi có bất kỳ phát hiện nào ở mức thấp, trung bình hay cao.

Kết quả ngày 22/12/2026: 0 phát hiện.

Đã sửa trước khi đạt:

| Detector               | Mức        | Chỗ                                                                       | Sửa                                                                                                                                                                                              |
| ---------------------- | ---------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `arbitrary-send-erc20` | Cao        | `LandEscrow.placeDeposit`, `fundBalance`                                  | Hàm đã chặn người gọi khác bên mua, nhưng `transferFrom` lấy `from` từ điều khoản. Nay lấy `from = msg.sender`, nên không thể kéo tiền của ai khác, kể cả khi sau này có người bỏ dòng kiểm tra. |
| `uninitialized-local`  | Trung bình | `LandEscrow.payObligation` (`amount`), `LandRegistry.propose` (`version`) | Gán giá trị đầu tường minh. Hành vi không đổi: `version = 0` là đúng cho MINT.                                                                                                                   |

Bỏ qua có lý do: detector `timestamp` (mức thấp). Các hạn so với `block.timestamp` là hạn nộp tiền, hạn công chứng, hạn định danh, đều cách nhau nhiều ngày; vài giây lệch của một khối không đổi kết quả.

## Rà bảo mật

Đã xem:

| Mục                        | Kết quả                                                                                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phiên và CSRF              | Cookie phiên `httpOnly`, `SameSite=Lax`, `Secure` khi API chạy HTTPS; mọi yêu cầu ghi của người đã đăng nhập cần header CSRF khớp cookie (double-submit).            |
| Đăng nhập ví               | Thông điệp EIP-4361 có nonce dùng một lần, lưu ở `auth_nonces`; giới hạn 30 yêu cầu đăng nhập mỗi phút mỗi địa chỉ (`rate-limit.test.ts`).                           |
| Chuyển hướng sau đăng nhập | Chỉ nhận đường dẫn nội bộ (`safeReturnPath`); mock VNeID chỉ chuyển về địa chỉ đã cấu hình.                                                                          |
| CORS                       | Chỉ `WEB_ORIGIN`, có `credentials`.                                                                                                                                  |
| SQL                        | Mọi truy vấn qua Kysely có tham số; không có `sql.raw` hay `sql.lit`.                                                                                                |
| Callback của đối tác       | `POST /internal/bank/events`, `/internal/tax/events` kiểm chữ ký HMAC và thời điểm; sai chữ ký trả 401 (`records.test.ts`).                                          |
| Tệp tải lên                | Kiểm loại tệp theo byte đầu (PDF, PNG, JPEG), mã hóa trước khi lưu IPFS, kiểm dấu vân tay khi tải về (`records.test.ts`, mục tài liệu).                              |
| Nhật ký và lỗi             | Nhật ký JSON chỉ ghi thông điệp lỗi, không ghi body; lỗi trả về theo RFC 9457 có `code` và câu cố định.                                                              |
| Bí mật trong repo          | `.env`, `infra/kubo/swarm.key` nằm trong `.gitignore`. `.env.example` chỉ có giá trị cho máy phát triển; khóa ngân hàng mô phỏng là khóa công khai số 5 của Hardhat. |
| Mã demo                    | Bản build thường không chứa tài khoản Hardhat (`apps/web/test/build.test.ts`).                                                                                       |

Còn lại (ghi ở giới hạn của `README.md`):

- Mọi cán bộ có vai trò đọc được mọi tài liệu; mỗi lần đọc tài liệu có dữ liệu cá nhân được ghi nhật ký. Nên giới hạn theo hồ sơ được giao khi có phân công hồ sơ.
- API không đặt các header bảo mật cho trình duyệt (CSP, `X-Frame-Options`) vì chỉ trả JSON. Khi triển khai web thật, máy chủ tĩnh phục vụ web cần đặt các header này.
