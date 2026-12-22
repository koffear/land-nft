import { useState } from 'react';
import { api } from '../api/client.js';
import { Button } from './Button.js';
import { ErrorWithRetry } from './QueryState.js';

const EXTENSION: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/** Downloads a stored document; the API decides who may read it and logs reads of personal data (rule 10). */
export function DocumentLink({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const document_ = await api('GET /documents/:id', { params: { id } });
      const bytes = Uint8Array.from(atob(document_.contentBase64), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: document_.mime }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${name}.${EXTENSION[document_.mime] ?? 'bin'}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col gap-2">
      <Button variant="secondary" busy={busy} onClick={() => void download()}>
        Tải về <span className="sr-only">{name}</span>
      </Button>
      {error !== null && <ErrorWithRetry error={error} retry={() => void download()} />}
    </span>
  );
}
