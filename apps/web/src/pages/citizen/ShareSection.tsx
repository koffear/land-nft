import { SHAREABLE_FIELDS } from '@land/domain';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useApiMutation } from '../../api/queries.js';
import type { ShareGrant } from '../../api/responses.js';
import { formatDateTime } from '../../copy/format.js';
import { Button } from '../../ui/Button.js';
import { Checkbox, Field, TextInput } from '../../ui/fields.js';
import { Section } from '../../ui/layout.js';
import { ErrorWithRetry } from '../../ui/QueryState.js';

type ShareField = (typeof SHAREABLE_FIELDS)[number];

const FIELD_LABEL: Record<ShareField, string> = {
  land_code: 'Mã thửa',
  area_m2: 'Diện tích',
  land_use_code: 'Mục đích sử dụng',
  term_end: 'Thời hạn sử dụng',
  holders: 'Tên người sử dụng đất',
  restrictions: 'Các hạn chế',
  certificate: 'Số Giấy chứng nhận',
};

function QrCode({ url }: { url: string }) {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 200 }).then(setImage, () => {
      setImage(null);
    });
  }, [url]);
  return image ? (
    <img src={image} width={200} height={200} alt="Mã QR mở đường dẫn chia sẻ" />
  ) : null;
}

/** The holder picks which fields, how many views and how long; each grant is also a consent they can withdraw. */
export function ShareSection({ parcelId }: { parcelId: string }) {
  const create = useApiMutation('POST /parcels/:id/share-grants');
  const revoke = useApiMutation('DELETE /share-grants/:id');
  const [fields, setFields] = useState<ShareField[]>(['land_code', 'area_m2', 'restrictions']);
  const [maxViews, setMaxViews] = useState(3);
  const [days, setDays] = useState(7);
  const [grant, setGrant] = useState<ShareGrant | null>(null);

  return (
    <Section title="Chia sẻ hồ sơ bằng mã QR">
      <fieldset className="space-y-1">
        <legend className="font-medium">Thông tin được xem</legend>
        {SHAREABLE_FIELDS.map((field) => (
          <Checkbox
            key={field}
            label={FIELD_LABEL[field]}
            checked={fields.includes(field)}
            onChange={(event) => {
              setFields(
                event.target.checked ? [...fields, field] : fields.filter((item) => item !== field),
              );
            }}
          />
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Số lượt xem tối đa">
          {(props) => (
            <TextInput
              {...props}
              type="number"
              min={1}
              max={20}
              value={maxViews}
              onChange={(event) => {
                setMaxViews(Number(event.target.value));
              }}
            />
          )}
        </Field>
        <Field label="Hiệu lực (ngày)">
          {(props) => (
            <TextInput
              {...props}
              type="number"
              min={1}
              max={30}
              value={days}
              onChange={(event) => {
                setDays(Number(event.target.value));
              }}
            />
          )}
        </Field>
      </div>
      <Button
        disabled={fields.length === 0}
        busy={create.isPending}
        onClick={() => {
          create.mutate(
            { params: { id: parcelId }, body: { fields, maxViews, days } },
            { onSuccess: setGrant },
          );
        }}
      >
        Tạo mã chia sẻ
      </Button>
      {create.isError && <ErrorWithRetry error={create.error} />}
      {grant && (
        <div className="flex flex-col gap-4 rounded-md border border-line-soft p-4 sm:flex-row">
          <QrCode url={grant.url} />
          <div className="min-w-0 space-y-2">
            <p>
              Người nhận quét mã hoặc mở đường dẫn, rồi đăng nhập để xem. Hết hạn{' '}
              {formatDateTime(grant.expiresAt)}.
            </p>
            <p className="font-mono text-sm break-all">{grant.url}</p>
            <Button
              variant="danger"
              busy={revoke.isPending}
              onClick={() => {
                revoke.mutate(
                  { params: { id: grant.id } },
                  {
                    onSuccess: () => {
                      setGrant(null);
                    },
                  },
                );
              }}
            >
              Thu hồi mã này
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}
