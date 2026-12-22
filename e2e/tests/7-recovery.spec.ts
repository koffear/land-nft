import { expect, test } from '@playwright/test';
import { endRecoveryWait } from '../support/backdoor.js';
import { PEOPLE, WALLET } from '../support/people.js';
import { pdfFile, sign, signIn } from '../support/ui.js';

test('kịch bản 7: mất ví, khôi phục sau thời gian chờ, đất vẫn đứng tên người đó', async ({
  page,
}) => {
  await signIn(page, PEOPLE.heir, '/tai-khoan');
  await page.getByRole('button', { name: 'Ví', exact: true }).click();
  const picker = page.getByLabel(/tài khoản thử nghiệm/);
  const replacement = await picker
    .locator('option', { hasText: 'Hardhat #14' })
    .getAttribute('value');
  await picker.selectOption(replacement ?? '');
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await page.getByLabel(/Đơn đề nghị khôi phục ví/).setInputFiles(pdfFile('don-khoi-phuc'));
  await expect(page.getByText('Đã lưu: don-khoi-phuc.pdf')).toBeVisible();
  await page.getByRole('button', { name: /Gửi yêu cầu khôi phục bằng ví/ }).click();
  await expect(
    page.getByText('Đã gửi yêu cầu. Theo dõi trạng thái ở danh sách trên.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Phản đối' })).toBeVisible();

  await signIn(page, PEOPLE.landOfficer, '/can-bo/dinh-danh');
  await expect(page.getByText('Đang trong thời gian chờ phản đối')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xác nhận khôi phục ví' })).toHaveCount(0);
  // The officer reads the request letter before confirming.
  const letter = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải về don-de-nghi-khoi-phuc-vi' }).click();
  expect((await letter).suggestedFilename()).toBe('don-de-nghi-khoi-phuc-vi.pdf');
  await endRecoveryWait();
  await page.reload();
  await sign(page, 'Xác nhận khôi phục ví');

  await signIn(page, PEOPLE.heir, '/tai-khoan');
  await expect(page.getByText(new RegExp(WALLET.recovery, 'i'))).toBeVisible();
  await page.goto('/dat-cua-toi');
  await expect(page.getByText('DEMO-0005')).toBeVisible();
});
