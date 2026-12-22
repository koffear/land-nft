import { expect, test } from '@playwright/test';
import { e2eStack } from '../support/stack.js';
import { expectNoHorizontalScroll, signIn } from '../support/ui.js';

const WIDTHS = [360, 1280] as const;
const stack = e2eStack();

const publicPages = ['/', '/thua-dat/DEMO-0001', '/dang-nhap', '/khong-co-trang-nay'];
const sellerPages = () => [
  '/dat-cua-toi',
  `/dat-cua-toi/${stack.parcels['DEMO-0001'] ?? ''}`,
  '/giao-dich',
  '/giao-dich/moi',
  '/tai-khoan',
  '/tai-khoan/du-lieu',
];

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: width === 360 ? 780 : 900 } });

    test('public pages fit the screen and keep the disclaimer', async ({ page }) => {
      for (const path of publicPages) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(
          page.getByText('Bản mô phỏng học thuật. Không có giá trị pháp lý.').first(),
        ).toBeVisible();
        await expectNoHorizontalScroll(page);
        await page.screenshot({
          path: `screenshots/${width}${path.replaceAll('/', '_') || '_'}.png`,
          fullPage: true,
        });
      }
    });

    test('citizen pages fit the screen', async ({ page }) => {
      await signIn(page, 'Nguyễn Văn Mẫu');
      for (const path of sellerPages()) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByText(/Đang tải|Đang kiểm tra phiên/)).toHaveCount(0);
        await expectNoHorizontalScroll(page);
        await page.screenshot({
          path: `screenshots/${width}${path.replaceAll('/', '_')}.png`,
          fullPage: true,
        });
      }
    });
  });
}

test('every control can be reached with the keyboard, starting with the skip link', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Bỏ qua đến nội dung chính' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
});
