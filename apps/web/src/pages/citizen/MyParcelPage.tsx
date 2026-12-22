import { Link, useParams } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { formatDate, money } from '../../copy/format.js';
import { RESTRICTION_LABEL } from '../../copy/labels.js';
import { Alert } from '../../ui/Alert.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { ParcelFacts } from '../public/ParcelFacts.js';
import { ShareSection } from './ShareSection.js';

function ParcelDetail() {
  const { id = '' } = useParams();
  const record = useApiQuery('GET /parcels/:id', { params: { id } });
  return (
    <QueryState query={record}>
      {(parcel) => (
        <div className="space-y-6">
          <Section
            title="Thông tin thửa đất"
            actions={
              <Link
                className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 font-semibold text-white"
                to={`${pathTo('newDeal')}?thua=${parcel.id}`}
              >
                Bán thửa này qua ký quỹ
              </Link>
            }
          >
            <ParcelFacts parcel={parcel} />
            <Facts
              items={[
                [
                  'Người sử dụng đất',
                  parcel.holders
                    .map(
                      (holder) => `${holder.fullName}${holder.representative ? ' (đại diện)' : ''}`,
                    )
                    .join(', '),
                ],
                [
                  'Giấy chứng nhận',
                  parcel.certificate
                    ? `Vào sổ ${parcel.certificate.registryNo}, cấp ngày ${formatDate(parcel.certificate.issuedOn)}`
                    : 'Chưa có',
                ],
              ]}
            />
          </Section>
          <Section title="Hạn chế đang có">
            {parcel.restrictions.length === 0 ? (
              <p className="text-ink-muted">Không có hạn chế nào.</p>
            ) : (
              parcel.restrictions.map((item) => (
                <Alert
                  key={item.id}
                  tone={item.blocking ? 'danger' : 'warn'}
                  title={RESTRICTION_LABEL[item.kind]}
                >
                  Căn cứ {item.basisNo}, từ {formatDate(item.imposedAt)}
                  {item.securedAmount && `, số tiền bảo đảm ${money(item.securedAmount)}`}
                  {item.mortgagee && `, ngân hàng ${item.mortgagee}`}.
                </Alert>
              ))
            )}
          </Section>
          <ShareSection parcelId={parcel.id} />
        </div>
      )}
    </QueryState>
  );
}

export function MyParcelPage() {
  return (
    <>
      <PageHeader title="Chi tiết thửa đất" />
      <Guard>
        <ParcelDetail />
      </Guard>
    </>
  );
}
