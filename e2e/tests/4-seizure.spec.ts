import { expect, test } from '@playwright/test';
import { apiAs, simulateApproval } from '../support/backdoor.js';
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

test.describe.serial('đăng ký sang tên', () => {
  let deal = '';
  const id = () => deal.split('/').at(-1) ?? '';

  test('kịch bản 6: người trình không tự duyệt được ở giao diện, API và hợp đồng', async ({
    page,
  }) => {
    // DEMO-0004 is in a planning zone: the buyer must confirm reading the warning (rule 4).
    deal = await openDeal(page, 'DEMO-0004', WALLET.buyer);
    await buyerPays(page, deal, true);
    await notarize(page, deal);
    await noticeTaxes(page, deal);
    await payTaxes(page, deal);
    await submitRegistration(page, deal);

    await expect(page.getByRole('button', { name: /Ký duyệt/ })).toHaveCount(0);
    const view = await apiAs(page, 'GET', `/deals/${id()}`);
    const registration = view.body.registration as { id: string };
    // A crafted request from the submitter's own session.
    const api = await apiAs(page, 'POST', `/registrations/${registration.id}/approve`);
    expect(api.body.code).toBe('SAME_PERSON');
    // The submitter's wallet calling the contract directly.
    const chain = await simulateApproval(
      WALLET.landOfficer,
      BigInt(String(view.body.onchainDealId)),
    );
    expect(String(chain)).toContain('SamePerson');
  });

  test('kịch bản 4: kê biên ngay trước khi sang tên thì bị chặn, từ chối hồ sơ và hoàn tiền', async ({
    page,
  }) => {
    await signIn(page, PEOPLE.enforcer, '/can-bo/han-che');
    await page.getByLabel('Mã thửa đất').fill('DEMO-0004');
    await page.getByRole('button', { name: 'Tra cứu' }).click();
    await page.getByLabel('Loại hạn chế').selectOption('SEIZURE');
    await page.getByLabel('Số văn bản căn cứ').fill('QĐ-KB-E2E-01');
    await page.getByLabel(/^Văn bản căn cứ/).setInputFiles(pdfFile('quyet-dinh-ke-bien'));
    await expect(page.getByText('Đã lưu: quyet-dinh-ke-bien.pdf')).toBeVisible();
    await sign(page, 'Ghi nhận hạn chế');

    await signIn(page, PEOPLE.landApprover, `/can-bo/dang-ky/${id()}`);
    await page.getByRole('button', { name: 'Ký duyệt: sang tên và chi trả' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Ký và gửi' }).click();
    await expect(
      dialog.getByText(
        'Thửa đất đang bị ngăn chặn chuyển nhượng theo quyết định của cơ quan có thẩm quyền.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Để sau' }).click();

    await page.getByLabel('Lý do từ chối').fill('Thửa đất bị kê biên trước khi ký duyệt');
    await page.getByLabel(/Văn bản trả lời/).setInputFiles(pdfFile('tra-loi'));
    await expect(page.getByText('Đã lưu: tra-loi.pdf')).toBeVisible();
    await sign(page, 'Từ chối hồ sơ và hoàn tiền');

    await signIn(page, PEOPLE.buyer, deal);
    await expect(page.getByText('Giao dịch đã kết thúc và tiền đã được trả lại.')).toBeVisible();
    const money = page.getByRole('region', { name: 'Tiền đang ở đâu' });
    await expect(money.getByText(/Trả lại bên mua/)).toBeVisible({ timeout: 60_000 });
    await expect(money.getByText('3.000.000.000 ₫ · Đã chuyển xong')).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole('region', { name: 'Đất đang thuộc về ai' }).getByText(PEOPLE.seller),
    ).toBeVisible();
  });
});
