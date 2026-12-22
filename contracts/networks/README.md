# Người giữ vai trò theo mạng

`scripts/deploy.ts` và `scripts/grant-roles.ts` đọc `<chainId>.json` trong thư mục này cho mọi mạng khác chain cục bộ 31337. Sepolia có chainId 11155111.

```json
{
  "treasury": "0x…",
  "roles": {
    "identityOfficers": ["0x…"],
    "landOfficers": ["0x…"],
    "landApprovers": ["0x…"],
    "notaries": ["0x…"],
    "taxOfficers": ["0x…"],
    "escrowBanks": ["0x…"],
    "restrictionAuthorities": ["0x…"],
    "arbiters": ["0x…"]
  }
}
```

Mỗi danh sách phải có ít nhất một địa chỉ hợp lệ. `landOfficers` và `landApprovers` phải là những người khác nhau. `ESCROW_ROLE` không nằm trong file: script chỉ cấp vai trò này cho hợp đồng `LandEscrow` vừa triển khai.

## Triển khai lên Sepolia

Chưa chạy. Dự án chưa triển khai lên mạng công khai nào.

1. Đặt bí mật vào keystore của Hardhat, không đặt vào file:
   `pnpm --filter @land/contracts exec hardhat keystore set SEPOLIA_RPC_URL`
   `pnpm --filter @land/contracts exec hardhat keystore set SEPOLIA_DEPLOYER_KEY`
   Chỉ dùng ví thử nghiệm có ETH Sepolia, không dùng khóa của ví thật.
2. Soạn `contracts/networks/11155111.json` theo mẫu trên.
3. `pnpm --filter @land/contracts exec hardhat run --network sepolia scripts/deploy.ts`
4. `pnpm --filter @land/contracts exec hardhat run --network sepolia scripts/grant-roles.ts`
   Ví triển khai giữ `DEFAULT_ADMIN_ROLE` và phải là ví ký bước này.
5. Commit `packages/chain/src/deployments/11155111.json`. Indexer dùng `startBlock` trong file đó và cần tối thiểu 3 khối xác nhận trên Sepolia.
