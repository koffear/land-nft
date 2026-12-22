import type { PublicParcel } from '../../api/responses.js';
import { area, formatDate } from '../../copy/format.js';
import { LAND_USE_LABEL } from '../../copy/labels.js';
import { Facts } from '../../ui/layout.js';

export function ParcelFacts({
  parcel,
}: {
  parcel: Omit<PublicParcel, 'transferBlocked' | 'warnings'>;
}) {
  return (
    <Facts
      items={[
        ['Mã thửa', <span className="font-mono">{parcel.landCode}</span>],
        ['Tờ bản đồ, số thửa', `Tờ ${parcel.mapSheetNo}, thửa ${parcel.parcelNo}`],
        ['Diện tích', area(parcel.areaM2)],
        ['Mục đích sử dụng', LAND_USE_LABEL[parcel.landUseCode] ?? parcel.landUseCode],
        ['Thời hạn sử dụng', parcel.termEnd ? `Đến ${formatDate(parcel.termEnd)}` : 'Lâu dài'],
      ]}
    />
  );
}
