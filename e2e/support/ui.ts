import { type Page, expect } from '@playwright/test';

/** Signs in through mock VNeID exactly as a person would: login page, provider page, back to the portal. */
export async function signIn(page: Page, fullName: string, returnTo = '/') {
  await page.context().clearCookies();
  await page.goto(`/dang-nhap?quay-lai=${encodeURIComponent(returnTo)}`);
  await page.getByRole('link', { name: 'Đăng nhập bằng VNeID' }).click();
  await page.getByRole('button', { name: fullName, exact: true }).click();
  await page.waitForURL((url) => url.pathname === returnTo);
  await expect(page.getByRole('link', { name: fullName })).toBeVisible();
}

/** Opens the sign dialog of `button`, checks the summary is there, signs with the demo account and waits for the indexer. */
export async function sign(page: Page, button: string | RegExp) {
  await page.getByRole('button', { name: button, exact: typeof button === 'string' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Có hoàn tác được không')).toBeVisible();
  await dialog.getByRole('button', { name: 'Ký và gửi' }).click();
  const done = page.getByText(/^Đã xong: .* Trang đã cập nhật\.$/);
  await expect(done).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Đã hiểu' }).click();
}

/** Prompt 11.2: usable at 360 px means nothing wider than the screen. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'trang rộng hơn màn hình').toBeLessThanOrEqual(0);
}

/** A small PDF the documents API accepts (it checks the first bytes). */
export const pdfFile = (name: string) => ({
  name: `${name}.pdf`,
  mimeType: 'application/pdf',
  buffer: Buffer.from(`%PDF-1.4\n% ${name}\n%%EOF\n`, 'utf8'),
});
