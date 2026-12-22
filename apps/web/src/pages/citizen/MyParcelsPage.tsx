import { Link } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { pathTo } from '../../app/paths.js';
import { area } from '../../copy/format.js';
import { LAND_USE_LABEL } from '../../copy/labels.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';

function ParcelList() {
  const parcels = useApiQuery('GET /parcels/mine');
  return (
    <Section title="Thửa đất bạn đang đứng tên">
      <QueryState
        query={parcels}
        isEmpty={(items) => items.length === 0}
        empty="Bạn chưa đứng tên thửa đất nào trên hệ thống."
      >
        {(items) => (
          <ul className="divide-y divide-line-soft">
            {items.map((parcel) => (
              <li
                key={parcel.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <span>
                  <span className="font-mono font-semibold">{parcel.landCode}</span> ·{' '}
                  {area(parcel.areaM2)} · {LAND_USE_LABEL[parcel.landUseCode] ?? parcel.landUseCode}
                  {!parcel.representative && ' · cùng đứng tên'}
                </span>
                <Link
                  className="inline-flex min-h-11 items-center font-semibold text-accent underline"
                  to={pathTo('myParcel', { id: parcel.id })}
                >
                  Xem chi tiết
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Section>
  );
}

export function MyParcelsPage() {
  return (
    <>
      <PageHeader title="Đất của tôi" />
      <Guard>
        <ParcelList />
      </Guard>
    </>
  );
}
