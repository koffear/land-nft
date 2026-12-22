import { expect, test } from '@playwright/test';
import { apiAs, skipDays } from '../support/backdoor.js';
import { PEOPLE, WALLET } from '../support/people.js';
import { openDeal } from '../support/sale.js';
import { sign, signIn } from '../support/ui.js';

const FUND_DAYS = 7;

// Last in the run: scenario 5 moves the chain clock past the funding deadline for everyone.
test.describe.serial('đất đồng sử dụng', () => {
  let deal = '';

  test('kịch bản 2: chưa đủ người cùng đứng tên đồng ý thì không đặt cọc được', async ({
    page,
  }) => {
    deal = await openDeal(page, 'DEMO-0002', WALLET.buyer);
    await signIn(page, PEOPLE.buyer, deal);
    await expect(page.getByRole('button', { name: /Đặt cọc/ })).toHaveCount(0);
    await expect(page.getByText(/Người cùng đứng tên: Đồng ý bán/)).toBeVisible();
    const id = deal.split('/').at(-1) ?? '';
    const early = await apiAs(page, 'POST', `/deals/${id}/tx-requests`, {
      action: 'PLACE_DEPOSIT',
    });
    expect(early.status).toBeGreaterThanOrEqual(400);

    await signIn(page, PEOPLE.coHolder, deal);
    await sign(page, 'Đồng ý bán');

    await signIn(page, PEOPLE.buyer, deal);
    await page.getByRole('button', { name: /Yêu cầu phong tỏa/ }).click();
    await expect(page.getByText('Tiền mua đất · Ngân hàng đã phong tỏa')).toBeVisible({
      timeout: 60_000,
    });
    await sign(page, 'Cho phép ký quỹ nhận tiền');
    await sign(page, 'Đặt cọc 300.000.000 ₫');
    await expect(page.getByRole('button', { name: /Nộp đủ phần còn lại/ })).toBeVisible();
  });

  test('kịch bản 5: bên mua quá hạn nộp đủ tiền, tiền cọc thuộc bên bán', async ({ page }) => {
    await signIn(page, PEOPLE.seller, deal);
    await expect(page.getByRole('button', { name: 'Kết thúc vì bên kia quá hạn' })).toHaveCount(0);
    await skipDays(FUND_DAYS + 1);
    await page.reload();
    await sign(page, 'Kết thúc vì bên kia quá hạn');
    await expect(page.getByText('Giao dịch đã kết thúc và tiền đã được trả lại.')).toBeVisible();
    const money = page.getByRole('region', { name: 'Tiền đang ở đâu' });
    await expect(money.getByText(/Bên bán nhận/)).toBeVisible({ timeout: 60_000 });
    await expect(money.getByText('300.000.000 ₫ · Đã chuyển xong')).toBeVisible({
      timeout: 60_000,
    });
  });
});
