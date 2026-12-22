import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { NewDealPage } from '../src/pages/deal/NewDealPage.js';
import { person, renderAt, stubApi } from './harness.js';

const parcel = {
  id: '00000000-0000-4000-8000-00000000p001',
  landCode: '01001-12-345',
  representative: true,
};

describe('lập giao dịch', () => {
  it('explains a wrong wallet or amount next to the field', async () => {
    stubApi({ 'GET /me': person(), 'GET /parcels/mine': [parcel] });
    renderAt(`/moi?thua=${parcel.id}`, [{ path: '/moi', element: <NewDealPage /> }]);
    await userEvent.type(await screen.findByLabelText('Ví của bên mua'), '0x123');
    await userEvent.type(screen.getByLabelText(/Giá chuyển nhượng/), '3.000');
    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra điều kiện' }));
    expect(await screen.findByText('Địa chỉ ví không hợp lệ')).toBeInTheDocument();
    expect(screen.getByText('Số tiền phải lớn hơn 0')).toBeInTheDocument();
    expect(screen.getByLabelText('Ví của bên mua')).toHaveAttribute('aria-invalid', 'true');
  });

  it('cannot create the deal before the eligibility check passes', async () => {
    stubApi({ 'GET /me': person(), 'GET /parcels/mine': [parcel] });
    renderAt('/moi', [{ path: '/moi', element: <NewDealPage /> }]);
    expect(await screen.findByRole('button', { name: 'Lập giao dịch' })).toBeDisabled();
  });

  it('says why when the person represents no parcel', async () => {
    stubApi({ 'GET /me': person(), 'GET /parcels/mine': [] });
    renderAt('/moi', [{ path: '/moi', element: <NewDealPage /> }]);
    expect(await screen.findByText(/chưa đứng tên đại diện/)).toBeInTheDocument();
  });

  it('asks an anonymous visitor to sign in', async () => {
    stubApi({});
    renderAt('/moi', [{ path: '/moi', element: <NewDealPage /> }]);
    expect(await screen.findByRole('link', { name: 'Đăng nhập bằng VNeID' })).toBeInTheDocument();
  });
});
