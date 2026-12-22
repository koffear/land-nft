# Land NFT & Atomic DvP Escrow

> Bản mô phỏng học thuật. Không có giá trị pháp lý.

Hệ thống giữ tiền mua đất cho đến khi sang tên xong. Bản ghi số của thửa đất (ERC-721 có kiểm soát) đi theo kết quả đăng ký đất đai. Biên nhận VND (ERC-20 khép kín) là biên nhận của khoản tiền ngân hàng đang phong tỏa. Khi người ký duyệt đăng ký biến động ký, tiền và bản ghi đổi chủ trong cùng một giao dịch. Không có bước nào để một bên cầm tiền mà bên kia chưa có đất.

## Chạy demo

Cần Node.js 22.12 trở lên và pnpm 12. Không cần Docker: PostgreSQL chạy nhúng (`embedded-postgres`), IPFS Kubo và node Hardhat được tải về cùng thư viện.

```sh
pnpm install
pnpm dev
```

Mở `http://127.0.0.1:5173`. Lệnh `pnpm dev` dựng chuỗi Hardhat, CSDL, IPFS, API, indexer và dịch vụ mô phỏng, đưa 5 thửa demo lên chuỗi, rồi chạy web ở chế độ demo. Dữ liệu chỉ nằm trong bộ nhớ: Ctrl+C để dừng, chạy lại (hoặc `pnpm demo:reset`) là về trạng thái ban đầu.

Năm thửa demo:

| Mã thửa     | Tình trạng                                             |
| ----------- | ------------------------------------------------------ |
| `DEMO-0001` | Bình thường, một người đứng tên                        |
| `DEMO-0002` | Hai người cùng sử dụng: cần người thứ hai đồng ý       |
| `DEMO-0003` | Đang thế chấp 1.000.000.000 ₫                          |
| `DEMO-0004` | Thuộc quy hoạch: chỉ cảnh báo, bên mua xác nhận đã đọc |
| `DEMO-0005` | Đang bị kê biên: không giao dịch được                  |

Đăng nhập: bấm "Đăng nhập", trang VNeID mô phỏng hiện danh sách người mẫu, bấm tên người muốn đóng vai. Ở chế độ demo, mỗi người mẫu ký bằng tài khoản Hardhat của mình; nút "Ví" cho đổi sang tài khoản khác.

Một giao dịch bán từ đầu đến cuối (giống kịch bản E2E 1):

1. **Nguyễn Văn Mẫu** (bên bán): "Đất của tôi" → `DEMO-0001` → "Bán thửa này qua ký quỹ". Nhập ví bên mua `0x71bE63f3384f5fb98995898A86B02Fb2426c5788`, giá, tiền cọc, tải thỏa thuận đặt cọc (PDF), rồi ký tạo giao dịch.
2. **Trần Thị Mẫu** (bên mua): mở giao dịch, phong tỏa tiền ở ngân hàng, đặt cọc, nộp đủ phần còn lại.
3. **Công chứng viên Mẫu**: ghi nhận hợp đồng đã công chứng.
4. **Cán bộ Thuế Mẫu**: ra thông báo thuế. Hai bên phong tỏa và nộp đúng số trong thông báo.
5. **Cán bộ Thụ lý Mẫu**: trình kết quả đăng ký. **Cán bộ Ký duyệt Mẫu**: ký duyệt; đất sang tên và tiền chi trả cùng lúc.

Trang giao dịch luôn trả lời ba câu: tiền đang ở đâu, đất đang thuộc về ai, tôi phải làm gì tiếp theo và hạn khi nào.

## Phần thật và phần mô phỏng

| Phần                               | Thật trong bản này                                                                                                                                | Mô phỏng                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Hợp đồng thông minh (`contracts/`) | Bốn hợp đồng Solidity 0.8.39 chạy trên Hardhat; script triển khai Sepolia sẵn sàng ([contracts/networks/README.md](contracts/networks/README.md)) | Chưa triển khai lên mạng công khai                                                                                          |
| CSDL, API, indexer, web            | PostgreSQL thật (nhúng), NestJS, indexer đọc sự kiện chuỗi, React                                                                                 |                                                                                                                             |
| Định danh                          | Phiên, gắn ví bằng chữ ký EIP-4361                                                                                                                | VNeID: trang chọn người mẫu trong `apps/mock-gateway`                                                                       |
| Ngân hàng                          | Biên nhận VND trên chuỗi, lệnh có khóa chống gửi lặp                                                                                              | Ngân hàng là `apps/mock-gateway`; nó giữ khóa ngân hàng mô phỏng (tài khoản Hardhat số 5, khóa công khai của Hardhat)       |
| Thuế                               | Số tiền lấy từ thông báo thuế, tỷ lệ từ bảng `legal_rules` theo ngày                                                                              | Cơ quan thuế là `apps/mock-gateway`                                                                                         |
| Hệ thống thông tin đất đai (LIS)   |                                                                                                                                                   | Mock trong `apps/mock-gateway`, có sẵn 5 thửa demo                                                                          |
| Lưu tài liệu                       | IPFS Kubo; tài liệu được mã hóa trước khi lưu                                                                                                     | `pnpm dev` chạy một node Kubo cục bộ; mạng riêng có swarm key chỉ có ở cấu hình Docker                                      |
| Ký giao dịch                       |                                                                                                                                                   | Chế độ demo ký bằng tài khoản Hardhat. Chỉ bật khi `VITE_DEMO_MODE=true` và chain 31337; bản build thường không chứa mã này |

Mức của từng use case (bắt buộc, thí điểm, chỉ demo) ghi ở [docs/TRACEABILITY.md](docs/TRACEABILITY.md).

## Lệnh

| Lệnh                          | Việc                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                | Cài thư viện                                                                                                          |
| `pnpm dev`                    | Chạy toàn bộ hệ thống và web ở chế độ demo (xem trên)                                                                 |
| `pnpm check`                  | Lint, định dạng, kiểu, hướng phụ thuộc, knip, kiểm tra liên kết W01–W12                                               |
| `pnpm test`                   | Test của mọi gói, kể cả hợp đồng                                                                                      |
| `pnpm verify`                 | `check`, `test` và build                                                                                              |
| `pnpm test:e2e`               | Tám kịch bản E2E bằng Playwright (cần `pnpm --filter @land/e2e exec playwright install chromium` lần đầu)             |
| `pnpm coverage`               | Độ phủ từng gói TypeScript và độ phủ dòng của hợp đồng                                                                |
| `pnpm slither`                | Phân tích tĩnh hợp đồng bằng Slither (cần `pip install slither-analyzer solc-select` và `solc-select install 0.8.39`) |
| `pnpm generate`               | Biên dịch hợp đồng, sinh lại ABI trong `@land/chain` và `docs/openapi.json`                                           |
| `pnpm infra:up`, `infra:down` | PostgreSQL và Kubo bằng Docker Compose (cần `.env` chép từ `.env.example`). Không cần cho `pnpm dev`                  |

Lệnh riêng của hợp đồng (`pnpm --filter @land/contracts <lệnh>`): `demo` (năm bước trên chain trong bộ nhớ), `coverage:branches` (độ phủ nhánh, cần Foundry), `node`, `deploy:local`.

## Số liệu và cách đo lại

Đo ngày 22/12/2026 trên Windows 11, Node 22. Mỗi số chạy lại được bằng lệnh bên cạnh.

| Số liệu                                           | Kết quả                                                                  | Lệnh                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------- |
| Test hợp đồng                                     | 115 đạt (113 Solidity, 2 TypeScript)                                     | `pnpm --filter @land/contracts test`     |
| Độ phủ dòng của bốn hợp đồng                      | 100%                                                                     | `pnpm --filter @land/contracts coverage` |
| Test API                                          | 111 đạt                                                                  | `pnpm --filter @land/api test`           |
| Kịch bản E2E                                      | 13 test đạt (bố cục, bàn phím và tám kịch bản), khoảng 3,6 phút một lượt | `pnpm test:e2e`                          |
| Phát hiện Slither (thấp trở lên, trừ `timestamp`) | 0                                                                        | `pnpm slither`                           |

Độ phủ các gói TypeScript xem bằng `pnpm coverage`. Số của `apps/api` chỉ tính mã chạy trong tiến trình test; phần lớn test API gọi qua HTTP tới một tiến trình API riêng, nên phần đó không được đếm.

## Giới hạn đã biết

- Chưa chạy với ví trình duyệt thật (MetaMask) hay trên Sepolia; mọi lần chạy đều ở chế độ demo trên Hardhat.
- Mọi cán bộ có vai trò đều đọc được mọi tài liệu (mỗi lần đọc tài liệu có dữ liệu cá nhân đều ghi nhật ký). Chưa giới hạn theo hồ sơ được giao.
- Hồ sơ đã ghi sổ LIS mà giao dịch chuỗi chưa thành công vẫn nằm ở hàng chờ để ký lại; hệ thống chưa tự báo người trực sau 15 phút ([docs/RUNBOOK.md](docs/RUNBOOK.md), mục 3).
- Web chỉ soạn hồ sơ biến động loại cấp mới (MINT). Thừa kế, tặng cho soạn qua API; tách, hợp thửa mới thử ở mức hợp đồng.
- Tin rao chuyển nhượng (`FEATURE_LISTINGS`) mặc định tắt và không có trang.
- Hạn chót trên chuỗi dùng `block.timestamp`; chỉ hợp với hạn tính theo ngày.
- `pnpm infra:up` (Docker Compose) chưa được kiểm chứng trên máy phát triển vì máy không có Docker.

## Tài liệu

- [docs/PROGRESS.md](docs/PROGRESS.md): tiến độ từng giai đoạn và lệnh đã chạy.
- [docs/DECISIONS.md](docs/DECISIONS.md): mâu thuẫn giữa các nguồn và lựa chọn.
- [docs/TRACEABILITY.md](docs/TRACEABILITY.md): UC01–UC24 tới route, trang, test.
- [docs/RUNBOOK.md](docs/RUNBOOK.md): xử lý sự cố.
- [docs/SECURITY.md](docs/SECURITY.md): mười quy tắc và test bảo vệ, kết quả rà bảo mật.
- `docs/openapi.json`: mô tả API, sinh từ mã.
