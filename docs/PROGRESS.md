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

## Việc tiếp theo

Giai đoạn 2: cơ sở dữ liệu (Kysely, migration SQL, ràng buộc mục 7.3), W04, W05, W12. Cần PostgreSQL 16.

## Trở ngại đã biết

- Máy phát triển chưa có Docker, PostgreSQL hay WSL. Giai đoạn 2 cần PostgreSQL 16 thật.
- Thư mục dự án nằm trong OneDrive và có ký tự tiếng Việt, dấu cách trong đường dẫn. OneDrive đồng bộ cả `node_modules`, có thể chậm hoặc khóa file.
