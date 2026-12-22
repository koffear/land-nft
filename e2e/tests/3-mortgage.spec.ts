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
import { pdfFile, sign, signIn } from '../support/ui.js';

test('kịch bản 3: đất thế chấp, ngân hàng thu nợ trước, bên bán nhận phần còn lại', async ({
  page,
}) => {
  const deal = await openDeal(page, 'DEMO-0003', WALLET.buyer);
  await buyerPays(page, deal);

  await signIn(page, PEOPLE.mortgageBank, deal);
  await page.getByLabel(/Số nợ cần thu khi sang tên/).fill('1000000000');
  await page.getByLabel(/Văn bản cam kết giải chấp/).setInputFiles(pdfFile('cam-ket-giai-chap'));
  await expect(page.getByText('Đã lưu: cam-ket-giai-chap.pdf')).toBeVisible();
  await sign(page, 'Cam kết giải chấp');
  await expect(page.getByText(/Ngân hàng nhận chấp sẽ thu 1\.000\.000\.000 ₫/)).toBeVisible();

  await notarize(page, deal);
  await noticeTaxes(page, deal);
  await payTaxes(page, deal);
  await submitRegistration(page, deal);
  const id = deal.split('/').at(-1) ?? '';
  await signIn(page, PEOPLE.landApprover, `/can-bo/dang-ky/${id}`);
  await sign(page, 'Ký duyệt: sang tên và chi trả');

  await signIn(page, PEOPLE.seller, deal);
  const money = page.getByRole('region', { name: 'Tiền đang ở đâu' });
  // 3 tỷ: 1 tỷ to the lender, 2 tỷ to the seller, who paid the 60 triệu tax himself: 1,94 tỷ left.
  await expect(money.getByText('1.000.000.000 ₫ · Đã chuyển xong')).toBeVisible({
    timeout: 60_000,
  });
  await expect(money.getByText('2.000.000.000 ₫ · Đã chuyển xong')).toBeVisible();
  await expect(money.getByText('60.000.000 ₫ · Đã chuyển xong')).toBeVisible();
  await expect(page.getByText('Giao dịch đã hoàn tất.')).toBeVisible();
});
