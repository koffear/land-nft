import { useParams } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import { Guard } from '../../app/Guard.js';
import { area, formatDate, formatDateTime } from '../../copy/format.js';
import { LAND_USE_LABEL, RESTRICTION_LABEL } from '../../copy/labels.js';
import { Facts, PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';

function SharedRecordView() {
  const { token = '' } = useParams();
  const shared = useApiQuery('GET /share/:token', { params: { token } }, { retry: false });
  return (
    <QueryState query={shared}>
      {({ fields, watermark, expiresAt }) => (
        <Section title="Thông tin được chia sẻ">
          <p
            className="rounded-md border border-dashed border-line p-3 text-sm text-ink-muted"
            aria-label="Dấu nhận diện người xem"
          >
            Bản xem cho tài khoản {watermark.viewerId.slice(0, 8)} lúc{' '}
            {formatDateTime(watermark.viewedAt)}. Còn {watermark.viewsLeft} lượt xem, hết hạn{' '}
            {formatDateTime(expiresAt)}. Không sao chép cho người khác.
          </p>
          <Facts
            items={[
              ...(fields.landCode ? ([['Mã thửa', fields.landCode]] as const) : []),
              ...(fields.areaM2 ? ([['Diện tích', area(fields.areaM2)]] as const) : []),
              ...(fields.landUseCode
                ? ([
                    ['Mục đích sử dụng', LAND_USE_LABEL[fields.landUseCode] ?? fields.landUseCode],
                  ] as const)
                : []),
              ...(fields.termEnd !== undefined
                ? ([['Thời hạn', fields.termEnd ? formatDate(fields.termEnd) : 'Lâu dài']] as const)
                : []),
              ...(fields.holders
                ? ([
                    [
                      'Người sử dụng đất',
                      fields.holders.map((holder) => holder.fullName).join(', '),
                    ],
                  ] as const)
                : []),
              ...(fields.restrictions
                ? ([
                    [
                      'Hạn chế',
                      fields.restrictions.length === 0
                        ? 'Không có'
                        : fields.restrictions
                            .map((item) => RESTRICTION_LABEL[item.kind])
                            .join(', '),
                    ],
                  ] as const)
                : []),
              ...(fields.certificate
                ? ([['Giấy chứng nhận', `Vào sổ ${fields.certificate.registryNo}`]] as const)
                : []),
            ]}
          />
        </Section>
      )}
    </QueryState>
  );
}

export function SharePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Hồ sơ thửa đất được chia sẻ">
        Chủ đất chọn những thông tin bạn được xem. Mỗi lần xem đều được ghi lại.
      </PageHeader>
      <Guard>
        <SharedRecordView />
      </Guard>
    </div>
  );
}
