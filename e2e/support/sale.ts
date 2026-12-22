import { type Page, expect } from '@playwright/test';
import { PEOPLE } from './people.js';
import { e2eStack } from './stack.js';
import { pdfFile, sign, signIn } from './ui.js';

const PRICE = '3000000000';
const DEPOSIT = '300000000';

/** The seller drafts the sale from their parcel page and signs it on chain; returns the tracking page path. */
export async function openDeal(page: Page, landCode: string, buyerWallet: string): Promise<string> {
  const parcelId = e2eStack().parcels[landCode] ?? '';
  await signIn(page, PEOPLE.seller, `/dat-cua-toi/${parcelId}`);
  await page.getByRole('link', { name: 'Bán thửa này qua ký quỹ' }).click();
  await page.getByLabel('Ví của bên mua').fill(buyerWallet);
  await page.getByRole('textbox', { name: 'Giá chuyển nhượng (đồng)' }).fill(PRICE);
  await page.getByRole('button', { name: 'Kiểm tra điều kiện' }).click();
  await expect(page.getByRole('button', { name: 'Lập giao dịch' })).toBeEnabled();
  await page.getByRole('textbox', { name: 'Tiền cọc (đồng)' }).fill(DEPOSIT);
  await page.getByLabel(/Thỏa thuận đặt cọc/).setInputFiles(pdfFile('thoa-thuan'));
  await expect(page.getByText('Đã lưu: thoa-thuan.pdf')).toBeVisible();
  await page.getByRole('button', { name: 'Lập giao dịch' }).click();
  await page.waitForURL(/\/giao-dich\/[0-9a-f-]{36}$/);
  const path = new URL(page.url()).pathname;
  await sign(page, 'Ký tạo giao dịch');
  return path;
}

/** Freezes money at the bank for the step on screen and waits until the bank confirms. */
async function lockAtBank(page: Page, purposeLabel: string) {
  await page.getByRole('button', { name: /Yêu cầu phong tỏa/ }).click();
  await expect(page.getByText(`${purposeLabel} · Ngân hàng đã phong tỏa`)).toBeVisible({
    timeout: 60_000,
  });
}

/** The buyer freezes the price, lets the escrow pull it, pays the deposit and then the rest. */
export async function buyerPays(page: Page, dealPath: string, acknowledgeWarning = false) {
  await signIn(page, PEOPLE.buyer, dealPath);
  await lockAtBank(page, 'Tiền mua đất');
  await sign(page, 'Cho phép ký quỹ nhận tiền');
  if (acknowledgeWarning) await page.getByRole('checkbox', { name: /Tôi đã đọc và hiểu/ }).check();
  await sign(page, 'Đặt cọc 300.000.000 ₫');
  await sign(page, 'Nộp đủ phần còn lại 2.700.000.000 ₫');
  await expect(page.getByText('3.000.000.000 ₫').first()).toBeVisible();
}

export async function notarize(page: Page, dealPath: string) {
  await signIn(page, PEOPLE.notary, dealPath);
  // One notary office cannot reuse a number, so each deal gets its own from the deal id in the path.
  await page.getByLabel('Số công chứng', { exact: true }).fill(`CC-${dealPath.slice(-8)}`);
  await page.getByLabel(/Hợp đồng chuyển nhượng đã công chứng/).setInputFiles(pdfFile('hop-dong'));
  await expect(page.getByText('Đã lưu: hop-dong.pdf')).toBeVisible();
  await sign(page, 'Ghi nhận đã công chứng');
}

/** Tax office declares, the mock tax authority sends the notice, the officer attests it. */
export async function noticeTaxes(page: Page, dealPath: string) {
  await signIn(page, PEOPLE.taxOfficer, dealPath);
  // The estimate label is checked in apps/web tests; here the notice can arrive before it renders.
  await page.getByRole('button', { name: /Gửi tờ khai/ }).click();
  await expect(page.getByRole('button', { name: 'Xác nhận thông báo thuế' })).toBeVisible({
    timeout: 60_000,
  });
  await sign(page, 'Xác nhận thông báo thuế');
}

/** Each side freezes and pays exactly what the notice says. */
export async function payTaxes(page: Page, dealPath: string) {
  await signIn(page, PEOPLE.seller, dealPath);
  await lockAtBank(page, 'Thuế thu nhập cá nhân');
  await sign(page, 'Cho phép ký quỹ nhận tiền');
  await sign(page, /Nộp thuế thu nhập cá nhân/i);
  await signIn(page, PEOPLE.buyer, dealPath);
  await lockAtBank(page, 'Lệ phí trước bạ');
  await sign(page, 'Cho phép ký quỹ nhận tiền');
  await sign(page, /Nộp lệ phí trước bạ/i);
}

export async function submitRegistration(page: Page, dealPath: string) {
  const id = dealPath.split('/').at(-1) ?? '';
  await signIn(page, PEOPLE.landOfficer, `/can-bo/dang-ky/${id}`);
  const suffix = id.slice(-8);
  await page.getByLabel('Số hồ sơ đăng ký biến động').fill(`HS-${suffix}`);
  await page.getByLabel('Số phát hành Giấy chứng nhận mới').fill(`GCN-${suffix}`);
  await page.getByLabel('Số vào sổ').fill(`VS-${suffix}`);
  await page.getByLabel('Ngày cấp').fill('2026-12-22');
  await sign(page, 'Trình kết quả đăng ký');
}
