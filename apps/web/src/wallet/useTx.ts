import type { TxRequest } from '@land/chain/browser';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BaseError, UserRejectedRequestError } from 'viem';
import { api } from '../api/client.js';
import { useWallet } from './WalletProvider.js';

export type TxPhase = 'idle' | 'preparing' | 'signing' | 'waiting' | 'done' | 'error';

const POLL_MS = 1000;
/** After this long the transaction is still fine on chain; the page just stops waiting for the indexer. */
const WAIT_LIMIT_MS = 90_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function rejectedByPerson(error: unknown): boolean {
  return (
    error instanceof BaseError &&
    error.walk((cause) => cause instanceof UserRejectedRequestError) !== null
  );
}

/** Prompt 8.1: the API prepares and simulates, the person signs, the page waits until the indexer has it. */
export function useTx() {
  const { signerFor } = useWallet();
  const queries = useQueryClient();
  const [phase, setPhase] = useState<TxPhase>('idle');
  const [error, setError] = useState<unknown>(null);
  const [hash, setHash] = useState<string | null>(null);

  async function waitIndexed(txHash: `0x${string}`): Promise<void> {
    const deadline = Date.now() + WAIT_LIMIT_MS;
    for (;;) {
      const status = await api('GET /tx/:hash', { params: { hash: txHash } });
      if (status.status === 'CONFIRMED') return;
      if (status.status === 'FAILED')
        throw new Error('Giao dịch bị từ chối trên hệ thống. Không có gì thay đổi.');
      if (Date.now() > deadline)
        throw new Error(
          'Đã gửi nhưng hệ thống chưa ghi nhận xong. Tải lại trang sau ít phút để xem kết quả.',
        );
      await sleep(POLL_MS);
    }
  }

  async function run(
    prepare: () => Promise<{ txRequest?: TxRequest | undefined }>,
  ): Promise<boolean> {
    setError(null);
    setHash(null);
    try {
      setPhase('preparing');
      const { txRequest } = await prepare();
      if (!txRequest) throw new Error('Máy chủ không trả về việc cần ký.');
      const signer = signerFor(txRequest.from);
      setPhase('signing');
      const sent = await signer.send(txRequest);
      setHash(sent);
      setPhase('waiting');
      await waitIndexed(sent);
      setPhase('done');
      await queries.invalidateQueries();
      return true;
    } catch (caught) {
      setError(
        rejectedByPerson(caught) ? new Error('Bạn đã hủy ký. Chưa có gì thay đổi.') : caught,
      );
      setPhase('error');
      return false;
    }
  }

  return {
    phase,
    error,
    hash,
    run,
    reset: () => {
      setPhase('idle');
    },
  };
}
