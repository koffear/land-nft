import type {
  DeployedContract,
  identityRegistryAbi,
  landEscrowAbi,
  landRegistryAbi,
  vndSettlementTokenAbi,
} from '@land/chain';
import { escrowHandlers } from './handlers/escrow.js';
import type { EventTable } from './handlers/event-types.js';
import { identityHandlers } from './handlers/identity.js';
import { registryHandlers } from './handlers/registry.js';
import { roleHandlers } from './handlers/roles.js';
import { settlementTokenHandlers } from './handlers/settlement-token.js';

interface ContractAbis {
  IdentityRegistry: typeof identityRegistryAbi;
  LandRegistry: typeof landRegistryAbi;
  VNDSettlementToken: typeof vndSettlementTokenAbi;
  LandEscrow: typeof landEscrowAbi;
}

const ERC_TRANSFER =
  'Người giữ bản ghi và số dư đọc thẳng từ chuỗi khi đối soát; mọi chuyển đổi có nghĩa đã có sự kiện riêng';

/** Every event of the four contracts, handled or ignored with a reason (prompt 8.3, W02). */
export const EVENT_TABLE = {
  IdentityRegistry: { ...identityHandlers, ...roleHandlers },
  LandRegistry: {
    ...registryHandlers,
    ...roleHandlers,
    Transfer: { ignored: `ERC-721: ${ERC_TRANSFER}` },
    Approval: { ignored: 'ERC-721 approve luôn bị hợp đồng chặn nên không bao giờ phát' },
    ApprovalForAll: {
      ignored: 'ERC-721 setApprovalForAll luôn bị hợp đồng chặn nên không bao giờ phát',
    },
    DealLockChanged: {
      ignored: 'Khóa thửa theo giao dịch chỉ dùng cho đối soát, đọc qua parcelOf',
    },
  },
  VNDSettlementToken: {
    ...settlementTokenHandlers,
    ...roleHandlers,
    Transfer: { ignored: `ERC-20: ${ERC_TRANSFER}` },
    Approval: { ignored: 'Hạn mức cho ký quỹ rút tiền là việc riêng của ví, không lưu' },
  },
  LandEscrow: { ...escrowHandlers, ...roleHandlers },
} satisfies { [C in DeployedContract]: EventTable<ContractAbis[C]> };
