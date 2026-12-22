import { useState } from 'react';
import { Link } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import { pathTo } from '../../app/paths.js';
import { area } from '../../copy/format.js';
import { Button } from '../../ui/Button.js';
import { Field, TextInput } from '../../ui/fields.js';
import { PageHeader, Section } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';

const STEPS = [
  [
    'Bên mua nộp tiền vào ký quỹ',
    'Tiền được ngân hàng phong tỏa và giữ trong hệ thống ký quỹ, không nằm trong tay bên bán.',
  ],
  [
    'Công chứng và nộp thuế',
    'Hợp đồng được công chứng; thuế và lệ phí nộp theo đúng thông báo của cơ quan thuế.',
  ],
  [
    'Sang tên và chi trả cùng lúc',
    'Khi cán bộ ký duyệt đăng ký, quyền sử dụng đất sang bên mua và tiền sang bên bán trong cùng một lần. Nếu không thành, tiền được trả lại.',
  ],
] as const;

export function HomePage() {
  const [term, setTerm] = useState('');
  const [query, setQuery] = useState('');
  const results = useApiQuery(
    'GET /public/parcels',
    { query: { q: query, limit: '10' } },
    { enabled: query !== '' },
  );

  return (
    <div className="space-y-8">
      <PageHeader title="Tra cứu thửa đất">
        Nhập mã thửa để xem thông tin công khai và cảnh báo. Trang tra cứu không hiện tên người sử
        dụng đất, giá hay ví.
      </PageHeader>
      <form
        role="search"
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const code = term.trim().toUpperCase();
          if (code) setQuery(code);
        }}
      >
        <div className="flex-1">
          <Field label="Mã thửa đất" hint="Ví dụ: DEMO-0001">
            {(props) => (
              <TextInput
                {...props}
                value={term}
                onChange={(event) => {
                  setTerm(event.target.value);
                }}
                autoComplete="off"
              />
            )}
          </Field>
        </div>
        <Button type="submit">Tra cứu</Button>
      </form>
      {query !== '' && (
        <Section title={`Kết quả cho “${query}”`}>
          <QueryState
            query={results}
            isEmpty={(page) => page.items.length === 0}
            empty="Không thấy thửa đất nào có mã này."
          >
            {(page) => (
              <ul className="divide-y divide-line-soft">
                {page.items.map((parcel) => (
                  <li
                    key={parcel.landCode}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <span>
                      <span className="font-mono font-semibold">{parcel.landCode}</span> ·{' '}
                      {area(parcel.areaM2)}
                    </span>
                    <Link
                      className="inline-flex min-h-11 items-center font-semibold text-accent underline"
                      to={pathTo('parcel', { code: parcel.landCode })}
                    >
                      Xem thửa <span className="sr-only">{parcel.landCode}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </Section>
      )}
      <Section title="Tiền được giữ như thế nào">
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(([title, text], index) => (
            <li key={title} className="space-y-1 rounded-md border border-line-soft p-4">
              <p className="text-sm font-semibold text-accent">Bước {index + 1}</p>
              <p className="font-semibold">{title}</p>
              <p className="text-ink-muted">{text}</p>
            </li>
          ))}
        </ol>
        <p>
          Bạn là chủ đất hay người mua?{' '}
          <Link className="font-semibold text-accent underline" to={pathTo('login')}>
            Đăng nhập
          </Link>{' '}
          để xem đất của mình và theo dõi giao dịch.
        </p>
      </Section>
    </div>
  );
}
