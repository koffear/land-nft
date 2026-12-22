import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChangeRequest } from '../src/api/responses.js';
import { ChangePage } from '../src/pages/staff/ChangePage.js';
import { person, renderAt, stubApi } from './harness.js';

const officer = person({
  userId: '00000000-0000-4000-8000-00000000c001',
  roles: [
    { role: 'LAND_OFFICER', organizationId: 'o', organizationName: 'VPĐKĐĐ' },
    { role: 'LAND_APPROVER', organizationId: 'o', organizationName: 'VPĐKĐĐ' },
  ],
});
const change = (proposer: string): ChangeRequest => ({
  id: '00000000-0000-4000-8000-00000000c0c1',
  kind: 'MINT',
  status: 'SUBMITTED',
  proposer_id: proposer,
  approver_id: null,
  onchain_proposal_id: '1',
  created_at: '2026-12-22T02:00:00.000Z',
  land_code: '01001-12-345',
});
const open = (item: ChangeRequest) => {
  stubApi({ 'GET /me': officer, 'GET /change-requests': [item] });
  renderAt(`/ho-so/${item.id}`, [{ path: '/ho-so/:id', element: <ChangePage /> }]);
};

describe('hồ sơ biến động', () => {
  it('blocks the proposer from approving their own request (scenario 6, UI layer)', async () => {
    open(change(officer.userId));
    expect(await screen.findByText(/không được tự ký duyệt/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ký duyệt' })).not.toBeInTheDocument();
  });

  it('lets another approver decide, and rejecting needs a reason document', async () => {
    open(change('00000000-0000-4000-8000-00000000c999'));
    expect(await screen.findByRole('button', { name: 'Ký duyệt' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeDisabled();
  });
});
