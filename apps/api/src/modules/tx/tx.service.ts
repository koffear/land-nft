import { Inject, Injectable } from '@nestjs/common';
import { type Hex, TransactionReceiptNotFoundError } from 'viem';
import { ChainService } from '../../core/chain.service.js';
import { TxRepository } from './tx.repository.js';

@Injectable()
export class TxService {
  constructor(
    @Inject(ChainService) private readonly chain: ChainService,
    @Inject(TxRepository) private readonly repository: TxRepository,
  ) {}

  async status(hash: Hex) {
    const receipt = await this.chain.client
      .getTransactionReceipt({ hash })
      .catch((error: unknown) => {
        if (error instanceof TransactionReceiptNotFoundError) return undefined;
        throw error;
      });
    if (!receipt) return { hash, status: 'PENDING' as const, indexed: false };
    if (receipt.status === 'reverted')
      return {
        hash,
        status: 'FAILED' as const,
        indexed: false,
        blockNumber: receipt.blockNumber.toString(),
      };
    const { processed } = await this.repository.indexed(
      this.chain.deployment.chainId,
      hash.toLowerCase(),
    );
    return {
      hash,
      status: processed ? ('CONFIRMED' as const) : ('INDEXING' as const),
      indexed: processed,
      blockNumber: receipt.blockNumber.toString(),
    };
  }
}
