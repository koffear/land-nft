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

## Việc tiếp theo

Giai đoạn 1: bốn hợp đồng, test theo mục 13.1, script triển khai và cấp vai trò, sinh ABI, `demo.ts`, W01.

## Trở ngại đã biết

- Máy phát triển chưa có Docker, PostgreSQL hay WSL. Giai đoạn 2 cần PostgreSQL 16 thật.
- Thư mục dự án nằm trong OneDrive và có ký tự tiếng Việt, dấu cách trong đường dẫn. OneDrive đồng bộ cả `node_modules`, có thể chậm hoặc khóa file.
