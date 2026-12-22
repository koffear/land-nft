import type { DealState, RoleCode } from '@land/domain';
import { useParams } from 'react-router';
import { Guard } from '../../app/Guard.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { DealTracker } from '../deal/DealPage.js';
import { DealList } from '../deal/DealList.js';

interface QueueProps {
  title: string;
  intro: string;
  roles: readonly RoleCode[];
  states: readonly DealState[];
  empty: string;
  target?: 'deal' | 'registration';
}

/** A staff desk is the list of deals waiting at its step; each opens the same tracker the parties see. */
function Queue({ title, intro, roles, states, empty, target = 'deal' }: QueueProps) {
  return (
    <>
      <PageHeader title={title}>{intro}</PageHeader>
      <Guard roles={roles}>
        <Section title="Đang chờ xử lý">
          <DealList states={states} target={target} empty={empty} />
        </Section>
      </Guard>
    </>
  );
}

export const NotaryPage = () => (
  <Queue
    title="Công chứng"
    intro="Hợp đồng đã đủ tiền trong ký quỹ chờ công chứng, và yêu cầu hủy hợp đồng đã công chứng."
    roles={['NOTARY']}
    states={['FUNDED', 'NOTARIZED', 'TAX_NOTICED', 'TAX_PAID']}
    empty="Không có hợp đồng nào chờ công chứng."
  />
);

export const TaxPage = () => (
  <Queue
    title="Thuế"
    intro="Hồ sơ đã công chứng chờ thông báo thuế, lệ phí."
    roles={['TAX_OFFICER']}
    states={['NOTARIZED', 'TAX_NOTICED']}
    empty="Không có hồ sơ nào chờ ra thông báo."
  />
);

export const BankPage = () => (
  <Queue
    title="Ngân hàng"
    intro="Giao dịch có thửa đất đang thế chấp tại ngân hàng của bạn chờ cam kết giải chấp."
    roles={['BANK_OPS']}
    states={['CREATED', 'DEPOSITED', 'FUNDED']}
    empty="Không có giao dịch nào cần ngân hàng xử lý."
  />
);

export const ArbitrationPage = () => (
  <Queue
    title="Trọng tài"
    intro="Giao dịch đang tranh chấp chờ phán quyết."
    roles={['ARBITER']}
    states={['DISPUTED']}
    empty="Không có tranh chấp nào."
  />
);

export const RegistrationsPage = () => (
  <Queue
    title="Đăng ký sang tên"
    intro="Hồ sơ đã nộp đủ thuế chờ trình, và hồ sơ đã trình chờ ký duyệt. Người trình không được tự duyệt."
    roles={['LAND_OFFICER', 'LAND_APPROVER']}
    states={['TAX_PAID', 'REGISTERING']}
    target="registration"
    empty="Không có hồ sơ nào."
  />
);

export function RegistrationPage() {
  const { id = '' } = useParams();
  return (
    <>
      <PageHeader title="Hồ sơ đăng ký sang tên">
        Duyệt hồ sơ là bước duy nhất sang tên đất và chi trả tiền, cùng một lúc.
      </PageHeader>
      <Guard roles={['LAND_OFFICER', 'LAND_APPROVER']}>
        <DealTracker id={id} />
      </Guard>
    </>
  );
}
