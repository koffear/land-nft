# Tiến độ

## Giai đoạn 0. Nền — xong ngày 22/12/2026

Đã làm:

- Monorepo pnpm (`pnpm-workspace.yaml`), TypeScript `strict` dùng chung qua `tsconfig.base.json`.
- ESLint có kiểu (`strictTypeChecked`), cấm `any`, `as unknown as`, `@ts-ignore`, hàm rỗng, `catch` rỗng, `TODO`/`FIXME`, cấm tắt luật trong mã.
- Prettier, dependency-cruiser với hướng phụ thuộc của prompt mục 5, knip.
- `tools/verify-wiring.ts` (`pnpm check:wiring`) có W10; các mã W khác được thêm ở giai đoạn tương ứng.
- `infra/docker-compose.yml`: PostgreSQL 16, Kubo mạng riêng (swarm key sinh cục bộ bằng `pnpm --filter @land/tools swarm-key`, tắt gateway, API chỉ nghe 127.0.0.1).
- CI: `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test` trên Ubuntu, Windows, macOS với Node 22.

Lệnh đã chạy trên máy phát triển (Windows 11, Node 26.15.1, pnpm 12.30.1):

| Lệnh                                  | Kết quả                                                   |
| ------------------------------------- | --------------------------------------------------------- |
| `pnpm install`                        | Đạt                                                       |
| `pnpm check`                          | Đạt: lint, format, typecheck, deps (0 vi phạm), knip, W10 |
| `pnpm test`                           | Đạt: 6/6 test của `@land/tools`                           |
| `pnpm --filter @land/tools swarm-key` | Tạo `infra/kubo/swarm.key`, file nằm trong `.gitignore`   |
| Tệp thử chứa mọi mẫu bị cấm           | ESLint báo đủ 6 lỗi; đã xóa tệp thử                       |

Chưa chạy:

- `docker compose`: máy phát triển chưa cài Docker, nên chưa kiểm chứng `infra/docker-compose.yml`.
- CI trên GitHub: chưa push.

## Giai đoạn 1. Hợp đồng — xong ngày 22/12/2026

Đã làm:

- Bốn hợp đồng theo prompt mục 7 trong `contracts/src`: `IdentityRegistry`, `LandRegistry`, `VNDSettlementToken`, `LandEscrow`. Solidity 0.8.39, OpenZeppelin 5.6.1. Chỗ khác hoặc thêm so với đặc tả ghi ở `DECISIONS.md` C01–C04.
- Test Solidity cho mọi hành vi ở mục 13.1 và 4 bất biến kiểm thử ngẫu nhiên theo chuỗi thao tác (`test/EscrowInvariants.t.sol`).
- `@land/chain`: ABI sinh từ bản biên dịch, hàm băm (`landKey`, `documentHash`, `certHash`, `recordHash`, `registryRef`, `bankRef`) có test với vector cố định.
- `@land/domain`: `formatVnd`.
- Script: `deploy.ts`, `grant-roles.ts`, `export-abi.ts`, `demo.ts`; người giữ vai trò cho mạng công khai đọc từ `contracts/networks/<chainId>.json` (hướng dẫn Sepolia ở `contracts/networks/README.md`, chưa chạy).
- W01 trong `pnpm check:wiring`; W10 đọc thêm `configVariable` của `hardhat.config.ts`.

Lệnh đã chạy:

| Lệnh                                                                        | Kết quả                                                                                                                                                                          |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                                | Đạt: lint, format, typecheck, deps (0 vi phạm, 26 module), knip, W01, W10                                                                                                        |
| `pnpm test`                                                                 | Đạt. Hợp đồng: 115 test (113 Solidity, 2 TypeScript). `@land/chain` 8, `@land/domain` 2, `@land/tools` 10. Trên máy này mất hơn 10 phút, phần lớn là bất biến chạy trong Hardhat |
| `pnpm --filter @land/contracts coverage:branches` (Foundry, 1 phút 29 giây) | Dòng 446/446, câu lệnh 622/622, nhánh 128/128, hàm 72/72; từng hợp đồng đều 100%                                                                                                 |
| `pnpm --filter @land/contracts demo`                                        | Đạt đủ 5 bước. Bước 4 quyết toán bị từ chối với lỗi `Blocked`, số dư và người giữ không đổi; bước 5 bên mua giữ bản ghi, bên bán nhận 3.000.000.000 ₫, kho bạc 75.000.000 ₫      |
| `hardhat node` rồi `pnpm --filter @land/contracts deploy:local`             | Đạt: ghi `packages/chain/src/deployments/31337.json`, cấp vai trò. Đã dừng node                                                                                                  |
| Sửa tay một ABI sinh ra rồi chạy `pnpm check:wiring`                        | W01 báo lỗi đúng hợp đồng; khôi phục thì đạt                                                                                                                                     |

Bất biến (256 lần chạy, mỗi lần 500 thao tác): mọi thao tác của handler đều có lần thành công, ví dụ `approveAndSettle` thành công 5 lần trong 6448 lần gọi ở một bất biến; số còn lại bị hợp đồng từ chối đúng trạng thái.

Chưa chạy:

- Triển khai Sepolia (theo prompt mục 15, chỉ chuẩn bị script và hướng dẫn).
- CI trên GitHub: chưa push.

## Giai đoạn 2. Dữ liệu — xong ngày 22/12/2026

Đã làm:

- `@land/db`: 5 migration SQL thuần (node-pg-migrate) cho 40 bảng và khung nhìn `public_parcels` theo mục 7.1, 7.2; ràng buộc mục 7.3 bằng CHECK, chỉ mục duy nhất có điều kiện, EXCLUDE và trigger; kiểu sinh bằng `kysely-codegen` (`pnpm --filter @land/db codegen`); seed vai trò từ `@land/domain` và `legal_rules` theo mục 7.4; `withChainContext` cho indexer ghi `app.tx_hash`, `app.actor_id`, `app.evidence_doc`.
- `@land/domain`: trạng thái giao dịch, loại thay đổi, cờ hạn chế, chín vai trò kèm vai trò trên chuỗi, chọn quy tắc pháp lý theo ngày.
- Script cấp vai trò trên chuỗi sinh từ `ROLES` của `@land/domain` (DECISIONS S08).
- W04, W05, W12 trong `pnpm check:wiring`. Chỗ khác đặc tả: DECISIONS S01–S08, T11, T12.

Lệnh đã chạy:

| Lệnh                                                                                       | Kết quả                                                                                                                                     |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                                               | Đạt: lint, format, typecheck, deps (0 vi phạm, 59 module), knip, W01, W04, W05, W10, W12                                                    |
| `pnpm --filter @land/db test` (PostgreSQL 16.16 thật)                                      | 49/49: mọi ràng buộc mục 7.3, luồng hợp lệ qua mọi trạng thái, seed, `public_parcels`, chuỗi băm `audit_logs` với 8 giao dịch ghi đồng thời |
| `pnpm --filter @land/domain test`, `@land/tools`, `@land/chain`                            | 9/9, 14/14, 8/8                                                                                                                             |
| `hardhat test nodejs`, `pnpm --filter @land/contracts demo` sau khi đổi cách cấp vai trò   | 2/2; demo đạt đủ 5 bước                                                                                                                     |
| Cố ý làm sai: đổi tên ràng buộc mong đợi, tắt kiểm tra `REGISTERED` trong trigger          | 2 test báo lỗi đúng chỗ; khôi phục thì đạt                                                                                                  |
| Cố ý làm sai: đảo thứ tự `change_kind`, sửa tay kiểu sinh ra, đổi tên vai trò trong domain | W04, W05, W12 lần lượt báo lỗi đúng tên; khôi phục thì đạt                                                                                  |

Chưa chạy:

- Test hợp đồng Solidity đầy đủ: hợp đồng không đổi từ giai đoạn 1.
- `embedded-postgres` trên CI Linux, macOS: chưa push.

## Giai đoạn 3. Indexer và mô phỏng — xong ngày 22/12/2026

Đã làm:

- `apps/indexer`: đọc log của bốn hợp đồng, xử lý mọi log của một giao dịch chuỗi trong một giao dịch CSDL theo `logIndex`, chống trùng theo `(chain_id, tx_hash, log_index)`, tiếp tục từ `sync_state`, dừng khi hash khối cuối đổi, ghi `UNMATCHED_EVENT` khi không ghép được. Bảng sự kiện có kiểu theo ABI: mỗi sự kiện có bộ xử lý hoặc lý do bỏ qua. Đối soát định kỳ người giữ, hạn chế, hash hồ sơ, tổng biên nhận (chỉ báo).
- `apps/mock-gateway`: VNeID (trang chọn người mẫu, mã dùng một lần, kết quả có chữ ký), ngân hàng (tài khoản, phong tỏa, chi trả; ký `lock`/`payout` bằng khóa tài khoản Hardhat số 5; idempotency; callback HMAC có thử lại), LIS (thửa mẫu DEMO-0001..0005, ghi sổ lặp trả cùng số), thuế (tính theo tỷ lệ API truyền vào, miễn thuế ghi lý do). Route lỗi `/dev/faults` chỉ có khi `CHAIN_ID=31337`.
- `packages/devstack`; `applyRate` trong `@land/domain`; chữ ký HMAC trong `@land/chain`; migration 0006 (`payouts.tax_notice_id`), 0007 (vai trò `land_api`, `land_indexer` cho quy tắc 1). W02.
- Chỗ khác đặc tả: DECISIONS C01 (cập nhật), S09, S10, T13–T18.

Lệnh đã chạy:

| Lệnh                                                                                        | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                                                | Đạt: lint, format, typecheck, deps (0 vi phạm, 99 module), knip, W01, W02, W04, W05, W10, W12                                                                                                                                                                                                                                                                                                                                               |
| `pnpm --filter @land/indexer test` (Hardhat node + PostgreSQL 16.16 thật), ba lần liên tiếp | 7/7 cả ba lần: kịch bản demo năm bước phản ánh đúng vào CSDL (bản ghi, người giữ, 9 bước trạng thái, khóa phong tỏa, 3 khoản chi, thuế đã nộp, kê biên ghi và gỡ, Giấy chứng nhận mới), không có `UNMATCHED_EVENT`; chạy lại vào CSDL mới theo từng bước cho ảnh chụp toàn bộ bảng y hệt; đọc lại khối đã xử lý không đổi gì; giao dịch quyết toán nhiều log; đối soát 0 lệch; gọi thẳng hợp đồng tạo `UNMATCHED_EVENT`; lệch khối thì dừng |
| `pnpm --filter @land/mock-gateway test`                                                     | 11/11: gửi lặp cùng khóa không tạo lệnh thứ hai, chi trả lặp không chi hai lần, tổng phong tỏa bằng tổng biên nhận trên chuỗi, thiếu tiền, callback lặp, trễ, hết thời gian, từ chối, sai chữ ký, LIS, thuế, VNeID                                                                                                                                                                                                                          |
| `pnpm --filter @land/db test`                                                               | 52/52 (thêm 3 test quyền `land_api`/`land_indexer`)                                                                                                                                                                                                                                                                                                                                                                                         |
| `pnpm test`                                                                                 | Đạt toàn bộ: domain 13, chain 10, db 52, devstack 1, indexer 7, mock-gateway 11, tools 16, contracts 115                                                                                                                                                                                                                                                                                                                                    |

Chưa chạy:

- Indexer và mock-gateway chạy như tiến trình dài (`pnpm dev`): chưa có `pnpm dev`, làm ở giai đoạn 4 khi có API.
- Callback của mock-gateway tới API thật: API chưa có; test dùng máy chủ nhận giả có kiểm chữ ký.

## Giai đoạn 4. API — xong ngày 22/12/2026

Đã làm:

- `apps/api` (NestJS 12, ESM): 20 module theo prompt 9.1, mỗi module có controller, service, repository. 60 route; route nào không khai báo `@Public`, `@Authenticated`, `@Roles` hay `@Hmac` thì ứng dụng không khởi động. Lỗi theo RFC 9457 với `code` ổn định, phân trang con trỏ, `Idempotency-Key`, CSRF hai lớp cookie, giới hạn tần suất, `x-request-id`.
- Đăng nhập VNeID qua mock-gateway, gắn ví bằng EIP-4361 (nonce dùng một lần), phiên trong cookie `HttpOnly`. Dữ liệu cá nhân mã hóa theo trường; tài liệu mã hóa rồi lưu IPFS, tải về thì kiểm tra lại dấu vân tay. Mỗi lần đọc dữ liệu cá nhân ghi `audit_logs` kèm mục đích.
- Giao dịch chuỗi theo `TxRequest` (T20). Ngân hàng qua `chain_outbox` (T27). Thuế lấy tỷ lệ từ `legal_rules` theo ngày; số tiền phải nộp lấy từ thông báo thuế, còn ước tính thì ghi rõ là ước tính.
- `docs/openapi.json` sinh từ schema Zod (`pnpm generate`); W07 trong `pnpm check:wiring`.
- `@land/devstack`: `startStack` chạy cả hệ thống (T19), `buildWorld` tạo 8 tổ chức, 10 cán bộ mẫu có ví trên chuỗi và tài khoản ngân hàng mẫu. `pnpm dev`.
- Sửa trong lúc test: callback VNeID trả 500 khi cookie trạng thái bị sửa (nay về trang đăng nhập); đối soát báo lệch giả khi chuỗi chạy trước indexer (T30).
- Chỗ khác đặc tả: T19–T31.

Lệnh đã chạy:

| Lệnh                                                                                        | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                                                | Đạt: lint, format, typecheck, deps (0 vi phạm, 234 module), knip, W01, W02, W04, W05, W07, W10, W12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `pnpm --filter @land/api test` (PostgreSQL, Hardhat, Kubo, mock-gateway, indexer, API thật) | 106/106. Ma trận quyền: 60 route × khách, người dân, 10 cán bộ. Luồng bán trọn vẹn tới quyết toán và chi trả qua ngân hàng; tự duyệt bị chặn (`SAME_PERSON`); tra cứu công khai không lộ tên, ví, giá, loại hạn chế; hủy hợp đồng đã công chứng; tranh chấp tiếp tục rồi chia tiền; quy hoạch bắt xác nhận đã đọc; từ chối đăng ký hoàn tiền; thế chấp cần cam kết giải chấp; kê biên chặn rồi gỡ; chia sẻ hồ sơ hết lượt, thu hồi, rút đồng ý; tài liệu bị sửa thì từ chối; khôi phục ví sau thời gian chờ; yêu cầu xóa dữ liệu; AML; nhật ký kiểm toán; callback HMAC sai chữ ký |
| `pnpm test`                                                                                 | Đạt toàn bộ: domain 13, chain 13, db 52, devstack 2, contracts 115, mock-gateway 11, indexer 7, tools 17, api 106                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `pnpm dev`                                                                                  | API trả `GET /public/parcels` và chuyển hướng VNeID trên cổng 3000; mock-gateway trên cổng 4100                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Chưa chạy:

- Dừng `pnpm dev` bằng Ctrl+C trong terminal tương tác: lúc kiểm tra, tiến trình bị `timeout` giết cứng nên các tiến trình con còn chạy và phải dừng tay.
- Giới hạn tần suất trên API đang chạy thật: chỉ có unit test (T22).

## Giai đoạn 5. Web — xong ngày 22/12/2026

Đã làm:

- `apps/web` (React 19, Vite 8, Tailwind 4, TanStack Query, react-hook-form, wagmi): đủ 23 trang của prompt 11.1. Thiết kế theo skill ui-ux-pro-max (phong cách tối giản cho cổng dịch vụ công, một màu nhấn `#0369A1`, nền sáng); bảng màu và cỡ chữ khai báo một lần trong `@theme` (T32).
- Trang theo dõi giao dịch trả lời ba câu: tiền đang ở đâu, đất thuộc về ai, tôi phải làm gì và hạn khi nào. Chỉ hiện nút người xem dùng được ở trạng thái hiện tại. Mỗi lần ký có hộp tóm tắt: việc gì, số tiền, hậu quả, có hoàn tác được không. Kết quả đã xác nhận hiện ở vùng thông báo của trang và nhận focus.
- Bốn trạng thái cho mọi trang dữ liệu; mỗi lỗi hợp đồng và mỗi mã lỗi API có câu tiếng Việt và việc nên làm. Tiền dạng `3.000.000.000 ₫`, giờ Việt Nam `dd/MM/yyyy HH:mm`. Trạng thái luôn có chữ và biểu tượng, không chỉ màu.
- Chế độ demo ký bằng tài khoản Hardhat, chỉ khi `VITE_DEMO_MODE=true` và chain 31337; bản build thường không có mã demo (T36).
- API thêm route cho web (T33), bước phong tỏa lệ phí ở `TAX_NOTICED` (T34), ẩn bước ký duyệt với chính người trình (T37). Bảng route của web sinh từ schema Zod (T35).
- `pnpm dev` chạy thêm web ở cổng 5173 và seed 5 thửa demo (T40). W03 và W09 trong `pnpm check:wiring` (T38).
- Khung E2E Playwright (T41), kiểm tra bố cục 360/1280 px và kịch bản 1.
- Sửa nhờ chạy thật: thông báo mất mạng là tiếng Anh của trình duyệt; số Giấy chứng nhận hiện `undefined`; nút chọn tệp hiện chữ tiếng Anh; thông báo “Đã xong” biến mất cùng nút ký.

Lệnh đã chạy:

| Lệnh                                                                  | Kết quả                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                          | Đạt: lint, format, typecheck, deps (0 vi phạm, 324 module), knip, W01, W02, W03, W04, W05, W07, W09, W10, W12                                                                                                                                                                                                                                |
| `pnpm --filter @land/web test`                                        | 22/22: trang theo dõi (ba câu trả lời, chỉ bước của người xem, cảnh báo quy hoạch chặn đặt cọc, tóm tắt trước khi ký, phong tỏa phần còn thiếu, số ước tính ghi rõ, lỗi có nút thử lại), chặn tự duyệt ở trang hồ sơ, biểu mẫu lập giao dịch, định tuyến, số tiền phong tỏa theo thông báo thuế, build không có mã demo (và có khi bật demo) |
| `pnpm --filter @land/tools test`                                      | 20/20, có test W03 và W09 bắt được liên kết sai, tên trang sai, trang không có đường vào                                                                                                                                                                                                                                                     |
| `pnpm --filter @land/api test`                                        | 110/110                                                                                                                                                                                                                                                                                                                                      |
| `pnpm --filter @land/e2e exec playwright test` (bố cục và kịch bản 1) | Đạt: 11 trang công khai và người dân không tràn ngang ở 360 px và 1280 px; phím Tab tới liên kết bỏ qua; kịch bản 1 qua giao diện từ lập giao dịch tới sang tên, người trình không thấy nút ký duyệt, bên bán nhận 3.000.000.000 ₫, ngân sách nhận 60.000.000 ₫ và 15.000.000 ₫. Đã xem ảnh chụp ở 360 px                                    |
| `pnpm dev`                                                            | Web trả 200 ở cổng 5173, API trả 5 thửa demo; dừng xong không còn tiến trình                                                                                                                                                                                                                                                                 |

Chưa chạy:

- Ví trình duyệt thật (MetaMask) trên Sepolia; chỉ chạy chế độ demo.
- Kiểm tra độ tương phản bằng công cụ đo; màu chọn theo cặp đạt AA của skill.
- Trang cán bộ ở 360 px ngoài các trang có trong kịch bản 1.

## Giai đoạn 6. Toàn hệ thống — xong ngày 22/12/2026

Đã làm:

- Tám kịch bản E2E qua giao diện ở `e2e/tests` (kịch bản 2 và 5 trong `9-joint-deadline.spec.ts`, 4 và 6 trong `4-seizure.spec.ts`), trên seed demo 5 thửa. Kịch bản 5 tua giờ chuỗi nên chạy cuối.
- Sửa nhờ chạy thật:
  - Số công chứng, số hồ sơ trùng trả 500: lỗi trùng khóa duy nhất giờ là `409 CONFLICT` có câu tiếng Việt (T42).
  - Cán bộ không thấy nút xác nhận khôi phục ví khi hết thời gian chờ (T43). Web dùng sai tên trạng thái `DONE`, nay một bảng trạng thái dùng chung cho hai trang.
  - Tiêu đề hộp thoại trùng `id` làm sai tên đọc của hộp thoại; nay dùng `useId`.
  - Kết quả tìm kiếm ở trang chủ là liên kết có mã thửa cho trình đọc màn hình.
  - Sau khi quyết toán, phong tỏa ở ngân hàng chuyển “Đã giải tỏa” (T44).
- Trang giao dịch có mục “Giấy tờ”, trang định danh có đơn khôi phục ví, tải về qua `GET /documents/:id` (T47).
- Test API mới: thừa kế/tặng cho qua hai cán bộ (`TRANSFER_NON_SALE`), số công chứng trùng bị từ chối, ký duyệt lại dùng đúng `registryRef` đã lưu (D06), danh sách khôi phục báo `READY`.
- W06, W08, W11 trong `pnpm check:wiring` (T45); `docs/TRACEABILITY.md` cho UC01–UC24.

Lệnh đã chạy:

| Lệnh                                      | Kết quả                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm test:e2e`, ba lần liền trên cùng mã | 13/13 mỗi lần (3,6 phút; 3,7 phút; 3,6 phút): bố cục 360/1280 px và bàn phím, tám kịch bản |
| `pnpm check`                              | Đạt: lint, format, typecheck, deps (0 vi phạm, 342 module), knip, W01–W12                  |
| `pnpm --filter @land/api test`            | 111/111, rồi `sale.test.ts` 11/11 sau khi thêm test ký duyệt lại                           |
| `pnpm --filter @land/web test`            | 22/22                                                                                      |
| `pnpm --filter @land/indexer test`        | 7/7                                                                                        |
| `pnpm --filter @land/tools test`          | 26/26                                                                                      |

Chưa chạy:

- E2E trên Sepolia hoặc với MetaMask; chỉ chế độ demo trên Hardhat.
- Trang cán bộ ở 360 px ngoài các trang có trong kịch bản.

## Giai đoạn 7. Hoàn thiện — xong ngày 22/12/2026

Đã làm:

- Slither 0.11.6 qua `pnpm slither` (`tools/src/slither.ts`), chạy trên bản sao `contracts/src` vì `foundry.toml` làm Slither gọi forge. Sửa hai phát hiện: `transferFrom` thành `safeTransferFrom` trong `LandEscrow`, khởi tạo rõ biến cục bộ. Bỏ qua `timestamp` có lý do ở `docs/SECURITY.md`. CI có job Slither riêng.
- Test cho mười quy tắc, bảng ở `docs/SECURITY.md`; thêm test danh sách hàm ghi trạng thái của bốn hợp đồng (quy tắc 3) và test backend không giữ khóa (quy tắc 8).
- README viết lại: chạy demo, phần thật và phần mô phỏng, số liệu kèm lệnh đo lại, giới hạn. `docs/RUNBOOK.md` cho bốn sự cố của mục 16.
- Bản clone sạch không chạy được vì thư mục `packages/chain/src/deployments` bị git bỏ qua; script deploy giờ tự tạo thư mục.
- Sửa sau rà soát:
  - Lệnh phong tỏa còn trong hàng chờ khi giao dịch đã đóng bị đánh dấu thất bại thay vì gửi đi, vì không bước nào giải tỏa được nữa (test trong `exits.test.ts`).
  - Lỗi trùng khóa duy nhất ghi nhật ký tên ràng buộc, không ghi giá trị.
  - W06 chỉ tính bảng khi gặp trong lời gọi Kysely hoặc tên cột.

Lệnh đã chạy trên bản clone sạch (commit `aba7f22`):

| Lệnh                                     | Kết quả                                                                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile`         | Đạt                                                                                                                                           |
| `pnpm verify`                            | Đạt: W01–W12; test hợp đồng 115, api 111, db 52, web 22, tools 28, chain 17, domain 13, mock-gateway 11, indexer 7, devstack 2; không bỏ test |
| `pnpm test:e2e`, ba lần liền             | 13/13 mỗi lần (3,6 phút; 3,7 phút; 3,7 phút)                                                                                                  |
| `pnpm dev`                               | Web lên ở cổng 5173; `GET /public/parcels/DEMO-0001/verify` báo có trên chuỗi, mã băm khớp                                                    |
| `pnpm slither` (trên bản làm việc)       | Đạt, 0 phát hiện                                                                                                                              |
| `pnpm --filter @land/contracts coverage` | 100% dòng ở bốn hợp đồng                                                                                                                      |

CI trên GitHub Actions (https://github.com/koffear/land-nft/actions), lần đầu lỗi ở hai máy và đã sửa:

- Windows: `postgres` không chạy dưới tài khoản quản trị của máy CI; nay bật, tắt bằng `pg_ctl` (T48).
- macOS: ESLint hết bộ nhớ trên máy 7 GB, tái hiện được ở máy phát triển với trần 1,5 GB; nay chạy với 4 GB (T49).

| Lần chạy                               | Kết quả                                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| 51210841940 (nhánh thử, cùng hai sửa)  | `pnpm check` và `pnpm test` đạt trên Windows và macOS                                        |
| 51213066440 (`main`, commit `344e14a`) | Ubuntu, Windows, Slither đạt; macOS bị hủy vì GitHub không có máy (“not acquired by Runner”) |

Chưa chạy:

- Sepolia, MetaMask, `pnpm infra:up` với Docker.

## Việc tiếp theo

Dự án đã qua cổng của cả tám giai đoạn. Việc còn lại nằm ở mục “Giới hạn đã biết” của README.

## Trở ngại đã biết

- Máy phát triển chưa có Docker, PostgreSQL hay WSL. Test dùng PostgreSQL thật qua `embedded-postgres` (T11); `pnpm dev` với Docker Compose chưa kiểm chứng được.
- Thư mục dự án nằm trong OneDrive và có ký tự tiếng Việt, dấu cách trong đường dẫn. OneDrive đồng bộ cả `node_modules`, có thể chậm hoặc khóa file.
