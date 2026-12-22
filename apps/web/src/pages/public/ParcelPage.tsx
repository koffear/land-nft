import { useParams } from 'react-router';
import { useApiQuery } from '../../api/queries.js';
import { RESTRICTION_LABEL } from '../../copy/labels.js';
import { Alert } from '../../ui/Alert.js';
import { Button } from '../../ui/Button.js';
import { PageHeader, Section, TechnicalDetails } from '../../ui/layout.js';
import { QueryState } from '../../ui/QueryState.js';
import { ParcelFacts } from './ParcelFacts.js';

function Verification({ code }: { code: string }) {
  const check = useApiQuery(
    'GET /public/parcels/:code/verify',
    { params: { code } },
    { enabled: false },
  );
  return (
    <Section title="Đối chiếu với hệ thống chuỗi">
      <p className="text-ink-muted">
        So thông tin trên trang với bản ghi gốc trên hệ thống chuỗi. Ai cũng tự kiểm tra được.
      </p>
      <Button variant="secondary" busy={check.isFetching} onClick={() => void check.refetch()}>
        Đối chiếu ngay
      </Button>
      {(check.isFetched || check.isFetching) && (
        <QueryState query={check}>
          {(result) =>
            !result.onChain ? (
              <Alert tone="warn" title="Thửa đất này chưa có bản ghi trên hệ thống chuỗi." />
            ) : result.recordHashMatches && result.transferBlockedMatches ? (
              <Alert
                tone="ok"
                title="Khớp: thông tin và tình trạng chuyển nhượng trùng với bản ghi gốc."
              />
            ) : (
              <Alert tone="danger" title="Không khớp với bản ghi gốc.">
                Đừng giao dịch dựa trên trang này; báo cho văn phòng đăng ký đất đai.
              </Alert>
            )
          }
        </QueryState>
      )}
      {check.data?.registry && (
        <TechnicalDetails>
          Mạng {check.data.chainId}, sổ đăng ký {check.data.registry}
        </TechnicalDetails>
      )}
    </Section>
  );
}

export function ParcelPage() {
  const { code = '' } = useParams();
  const parcel = useApiQuery('GET /public/parcels/:code', { params: { code } });
  return (
    <div className="space-y-6">
      <PageHeader title={`Thửa đất ${code}`} />
      <QueryState query={parcel}>
        {(data) => (
          <>
            {data.transferBlocked ? (
              <Alert tone="danger" title="Đang bị ngăn chặn chuyển nhượng">
                Thửa đất này hiện không mua bán được theo quyết định của cơ quan có thẩm quyền.
              </Alert>
            ) : (
              <Alert tone="ok" title="Không có quyết định ngăn chặn chuyển nhượng" />
            )}
            {data.warnings.map((kind) => (
              <Alert key={kind} tone="warn" title={RESTRICTION_LABEL[kind]}>
                Người mua phải đọc và xác nhận đã biết thông tin này trước khi đặt cọc.
              </Alert>
            ))}
            <Section title="Thông tin thửa đất">
              <ParcelFacts parcel={data} />
            </Section>
            <Verification code={code} />
          </>
        )}
      </QueryState>
    </div>
  );
}
