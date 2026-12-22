# Land NFT & Atomic DvP Escrow

> Bản mô phỏng học thuật. Không có giá trị pháp lý.

Hệ thống giữ tiền mua đất cho đến khi sang tên xong. Bản ghi số của thửa đất (ERC-721 có kiểm soát) đi theo kết quả đăng ký đất đai; biên nhận VND (ERC-20 khép kín) là biên nhận khoản tiền ngân hàng đang phong tỏa. Khi người ký duyệt đăng ký biến động ký, tiền và bản ghi đổi chủ trong cùng một giao dịch.

Dự án đang được xây theo từng giai đoạn. Xem tiến độ ở [docs/PROGRESS.md](docs/PROGRESS.md) và các quyết định ở [docs/DECISIONS.md](docs/DECISIONS.md).

## Yêu cầu

- Node.js 22 LTS trở lên, pnpm 12
- Docker (cho PostgreSQL 16 và IPFS Kubo)

## Lệnh hiện có

| Lệnh                          | Việc                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm install`                | Cài thư viện                                                                               |
| `pnpm check`                  | Lint, định dạng, kiểu, hướng phụ thuộc, knip, kiểm tra liên kết                            |
| `pnpm test`                   | Test đơn vị                                                                                |
| `pnpm verify`                 | `check`, `test` và build                                                                   |
| `pnpm infra:up`, `infra:down` | Dựng, dừng PostgreSQL và Kubo bằng Docker Compose (cần file `.env` chép từ `.env.example`) |
| `pnpm generate`               | Biên dịch hợp đồng và sinh lại ABI trong `@land/chain`                                     |

Lệnh của hợp đồng (`pnpm --filter @land/contracts <lệnh>`):

| Lệnh                | Việc                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------- |
| `demo`              | Chạy năm bước trên chain Hardhat trong bộ nhớ, in người giữ bản ghi và số dư mỗi bước |
| `test`              | Test Solidity (kể cả kiểm thử bất biến) và test TypeScript của script triển khai      |
| `coverage`          | Độ phủ dòng bằng Hardhat                                                              |
| `coverage:branches` | Độ phủ dòng và nhánh bằng Foundry                                                     |
| `node`              | Chạy node Hardhat cục bộ                                                              |
| `deploy:local`      | Triển khai và cấp vai trò lên node cục bộ, ghi địa chỉ vào `@land/chain`              |

Triển khai lên Sepolia: xem [contracts/networks/README.md](contracts/networks/README.md).
