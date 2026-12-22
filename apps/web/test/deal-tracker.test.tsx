import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { DealTracker } from '../src/pages/deal/DealPage.js';
import { deal } from './fixtures.js';
import { renderAt, stubApi } from './harness.js';

const ID = deal().id;
const show = (view: ReturnType<typeof deal>) => {
  stubApi({
    [`GET /deals/${ID}`]: view,
    'GET /banks': [{ id: '00000000-0000-4000-8000-0000000000b1', name: 'Ngân hàng ký quỹ' }],
  });
  renderAt('/', [{ path: '/', element: <DealTracker id={ID} /> }]);
};

describe('trang theo dõi giao dịch', () => {
  it('answers where the money is, who holds the land and what to do next', async () => {
    show(
      deal({
        money: { heldInEscrow: '300000000', bankLocks: [], payouts: [], mortgagePayoff: null },
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Tiền đang ở đâu' })).toBeInTheDocument();
    expect(screen.getByText('300.000.000 ₫')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Đất đang thuộc về ai' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tôi cần làm gì tiếp theo' })).toBeInTheDocument();
    expect(screen.getByText('Bạn không có việc gì phải làm lúc này.')).toBeInTheDocument();
  });

  it('shows only the steps the viewer can take, with their deadline', async () => {
    show(
      deal({
        nextSteps: [
          {
            action: 'PLACE_DEPOSIT',
            actor: 'BUYER',
            label: 'Đặt cọc',
            deadline: '2026-12-29T03:00:00.000Z',
          },
        ],
        waitingFor: [{ actor: 'SELLER', label: 'Rút lại đề nghị bán', deadline: null }],
      }),
    );
    expect(await screen.findByRole('button', { name: 'Đặt cọc 300.000.000 ₫' })).toBeEnabled();
    expect(screen.getByText(/hạn 29\/12\/2026 10:00/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ký duyệt/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Bên bán: Rút lại đề nghị bán/)).toBeInTheDocument();
  });

  it('keeps the deposit closed until the buyer confirms reading the planning warning', async () => {
    show(
      deal({
        warnings: ['INFO_PLANNING'],
        nextSteps: [{ action: 'PLACE_DEPOSIT', actor: 'BUYER', label: 'Đặt cọc', deadline: null }],
      }),
    );
    const pay = await screen.findByRole('button', { name: /Đặt cọc/ });
    expect(pay).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và hiểu/ }));
    expect(pay).toBeEnabled();
  });

  it('summarises a signature before it is made: what, amount, consequence, reversibility', async () => {
    show(
      deal({
        nextSteps: [{ action: 'PLACE_DEPOSIT', actor: 'BUYER', label: 'Đặt cọc', deadline: null }],
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Đặt cọc/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Chuyển tiền cọc vào hệ thống ký quỹ')).toBeInTheDocument();
    expect(within(dialog).getByText('Có hoàn tác được không')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ký và gửi' })).toBeInTheDocument();
  });

  it('asks the bank to freeze only what is still missing', async () => {
    show(
      deal({
        nextSteps: [
          {
            action: 'LOCK_FUNDS',
            actor: 'BUYER',
            label: 'Yêu cầu ngân hàng phong tỏa tiền cọc',
            deadline: null,
          },
        ],
      }),
    );
    expect(
      await screen.findByRole('button', { name: /Yêu cầu phong tỏa 3\.000\.000\.000 ₫/ }),
    ).toBeInTheDocument();
  });

  it('labels a pre-notice tax figure as an estimate', async () => {
    const view = deal({
      state: 'NOTARIZED',
      nextSteps: [
        {
          action: 'TAX_NOTICE',
          actor: 'TAX_OFFICER',
          label: 'Ra thông báo thuế, lệ phí',
          deadline: null,
        },
      ],
    });
    stubApi({
      [`GET /deals/${ID}`]: view,
      [`POST /deals/${ID}/tax-notices`]: {
        estimate: { sellerTax: '60000000', buyerFee: '15000000', isEstimate: true },
      },
    });
    renderAt('/', [{ path: '/', element: <DealTracker id={ID} /> }]);
    await userEvent.click(await screen.findByRole('button', { name: /Gửi tờ khai/ }));
    expect(await screen.findByText('Số ước tính, chưa phải số phải nộp')).toBeInTheDocument();
  });

  it('turns a failed load into a sentence with a retry', async () => {
    stubApi({});
    renderAt('/', [{ path: '/', element: <DealTracker id={ID} /> }]);
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument();
  });
});
