import { Link } from 'react-router';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { DealList } from './DealList.js';

export function DealsPage() {
  return (
    <>
      <PageHeader title="Giao dịch của tôi">
        Mỗi giao dịch cho biết tiền đang ở đâu, đất thuộc về ai và bạn cần làm gì tiếp theo.
      </PageHeader>
      <Guard>
        <Section
          title="Danh sách"
          actions={
            <Link
              className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 font-semibold text-white"
              to={pathTo('newDeal')}
            >
              Lập giao dịch bán đất
            </Link>
          }
        >
          <DealList empty="Bạn chưa có giao dịch nào." />
        </Section>
      </Guard>
    </>
  );
}
