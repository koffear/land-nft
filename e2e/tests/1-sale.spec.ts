import { expect, test } from '@playwright/test';
import { PEOPLE, WALLET } from '../support/people.js';
import {
  buyerPays,
  notarize,
  noticeTaxes,
  openDeal,
  payTaxes,
  submitRegistration,
} from '../support/sale.js';
import { expectNoHorizontalScroll, sign, signIn } from '../support/ui.js';

test('kịch bản 1: bán thông thường, sang tên và chi trả cùng lúc', async ({ page }) => {
  const deal = await openDeal(page, 'DEMO-0001', WALLET.buyer);
  await buyerPays(page, deal);
  await notarize(page, deal);
  await noticeTaxes(page, deal);
  await payTaxes(page, deal);
  await submitRegistration(page, deal);

  // Scenario 6 in the UI: the officer who submitted sees the approval as someone else's step.
  await expect(page.getByRole('button', { name: /Ký duyệt/ })).toHaveCount(0);
  await expect(page.getByText(/Người ký duyệt: Ký duyệt/)).toBeVisible();

  const id = deal.split('/').at(-1) ?? '';
  await signIn(page, PEOPLE.landApprover, `/can-bo/dang-ky/${id}`);
  await sign(page, 'Ký duyệt: sang tên và chi trả');

  await signIn(page, PEOPLE.buyer, deal);
  await expect(page.getByText('Giao dịch đã hoàn tất.')).toBeVisible();
  await expect(page.getByText('Đất đã sang tên bên mua.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Đất đang thuộc về ai' }).getByText(PEOPLE.buyer),
  ).toBeVisible();
  // The escrow pays the seller the whole price; each side paid its tax from money it froze itself.
  const money = page.getByRole('region', { name: 'Tiền đang ở đâu' });
  await expect(money.getByText('3.000.000.000 ₫ · Đã chuyển xong')).toBeVisible({
    timeout: 60_000,
  });
  await expect(money.getByText('60.000.000 ₫ · Đã chuyển xong')).toBeVisible();
  await expect(money.getByText('15.000.000 ₫ · Đã chuyển xong')).toBeVisible();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalScroll(page);
    await page.screenshot({ path: `screenshots/${width}_deal-settled.png`, fullPage: true });
  }
});
