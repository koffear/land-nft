import { useSearchParams } from 'react-router';
import { loginUrl } from '../../session/session.js';
import { Alert } from '../../ui/Alert.js';
import { PageHeader } from '../../ui/layout.js';

export function LoginPage() {
  const [search] = useSearchParams();
  const failed = search.get('loi') !== null;
  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title="Đăng nhập">
        Dùng tài khoản định danh điện tử VNeID. Bản mô phỏng có sẵn người mẫu để chọn.
      </PageHeader>
      {failed && (
        <Alert tone="danger" title="Phiên đăng nhập không hợp lệ hoặc đã hết hạn.">
          Bấm đăng nhập lại.
        </Alert>
      )}
      <a
        href={loginUrl(search.get('quay-lai') ?? '/')}
        className="inline-flex min-h-11 items-center rounded-md bg-accent px-5 font-semibold text-white hover:bg-accent-strong"
      >
        Đăng nhập bằng VNeID
      </a>
    </div>
  );
}
