import { expect, test } from '@playwright/test';
import { expireShareGrants } from '../support/backdoor.js';
import { PEOPLE, WALLET } from '../support/people.js';
import { e2eStack } from '../support/stack.js';
import { signIn } from '../support/ui.js';

const PERSONAL = [PEOPLE.seller, PEOPLE.coHolder, PEOPLE.heir, WALLET.seller, '0x', '₫'];

test('kịch bản 8: tra cứu công khai không lộ dữ liệu cá nhân; mã QR hết hạn, hết lượt, bị thu hồi thì không mở', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Mã thửa đất').fill('DEMO-0005');
  await page.getByRole('button', { name: 'Tra cứu' }).click();
  await page.getByRole('link', { name: 'Xem thửa DEMO-0005' }).click();
  await expect(page.getByText('Đang bị ngăn chặn chuyển nhượng')).toBeVisible();
  await page.getByRole('button', { name: 'Đối chiếu ngay' }).click();
  await expect(page.getByText(/^Khớp: /)).toBeVisible();
  const text = (await page.locator('main').innerText()).toLowerCase();
  for (const item of PERSONAL)
    expect(text, `trang công khai lộ “${item}”`).not.toContain(item.toLowerCase());
  expect(text).not.toContain('kê biên');

  const share = async () => {
    await page.getByRole('button', { name: 'Tạo mã chia sẻ' }).click();
    const url = await page.locator('p.font-mono').innerText();
    return new URL(url).pathname;
  };
  await signIn(page, PEOPLE.seller, `/dat-cua-toi/${e2eStack().parcels['DEMO-0002'] ?? ''}`);
  await page.getByLabel('Số lượt xem tối đa').fill('1');
  const once = await share();
  await page.getByRole('button', { name: 'Thu hồi mã này' }).click();
  await expect(page.locator('p.font-mono')).toHaveCount(0);
  const revoked = once;
  const used = await share();
  const expired = await share();

  await signIn(page, PEOPLE.buyer, used);
  await expect(page.getByLabel('Dấu nhận diện người xem')).toBeVisible();
  await expect(page.getByText('DEMO-0002')).toBeVisible();
  await expect(page.getByText(PEOPLE.seller)).toHaveCount(0);
  for (const path of [used, revoked]) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: /Thử lại/ })).toBeVisible();
    await expect(page.getByLabel('Dấu nhận diện người xem')).toHaveCount(0);
  }
  await expireShareGrants();
  await page.goto(expired);
  await expect(page.getByRole('button', { name: /Thử lại/ })).toBeVisible();
  await expect(page.getByLabel('Dấu nhận diện người xem')).toHaveCount(0);
});
