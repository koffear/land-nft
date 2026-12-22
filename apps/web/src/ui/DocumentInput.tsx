import type { z } from 'zod';
import type { documentUploadSchema } from '@land/domain';
import { useState } from 'react';
import { useApiMutation } from '../api/queries.js';
import { explain } from '../copy/problems.js';
import { Field } from './fields.js';

type DocumentKind = z.input<typeof documentUploadSchema>['kind'];

// Same types the API accepts after checking the file's first bytes (apps/api documents/content-type.ts).
const ACCEPTED = 'application/pdf,image/png,image/jpeg';

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Không đọc được tệp'));
    };
    reader.readAsDataURL(file);
  });
}

interface DocumentInputProps {
  label: string;
  kind: DocumentKind;
  containsPersonalData?: boolean;
  /** Called with the stored document id, or null when the person removes or replaces the file. */
  onChange: (documentId: string | null) => void;
  error?: string | undefined;
}

/** Uploads the file as soon as it is picked: the API encrypts it and keeps only a fingerprint for the chain. */
export function DocumentInput({
  label,
  kind,
  containsPersonalData = false,
  onChange,
  error,
}: DocumentInputProps) {
  const upload = useApiMutation('POST /documents');
  const [name, setName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const problem = readError ?? (upload.isError ? explain(upload.error).message : error);
  return (
    <Field
      label={label}
      hint="Tệp PDF, PNG hoặc JPEG. Tệp được mã hóa trước khi lưu."
      error={problem}
    >
      {(props) => (
        <div className="space-y-1">
          <input
            {...props}
            type="file"
            accept={ACCEPTED}
            // The native button speaks the browser's language; a Vietnamese label opens the same picker.
            className="peer sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              onChange(null);
              setName(null);
              setReadError(null);
              if (!file) return;
              toBase64(file).then(
                (contentBase64) => {
                  upload.mutate(
                    { body: { kind, contentBase64, containsPersonalData } },
                    {
                      onSuccess: (stored) => {
                        setName(file.name);
                        onChange(stored.id);
                      },
                    },
                  );
                },
                () => {
                  setReadError('Không đọc được tệp này. Hãy chọn lại tệp khác.');
                },
              );
            }}
          />
          <label
            htmlFor={props.id}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-line bg-surface px-4 font-semibold hover:bg-page peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
          >
            Chọn tệp
          </label>
          {!name && !upload.isPending && <p className="text-sm text-ink-muted">Chưa chọn tệp.</p>}
          {upload.isPending && (
            <p role="status" className="text-sm text-ink-muted">
              Đang tải lên…
            </p>
          )}
          {name && <p className="text-sm text-ok">Đã lưu: {name}</p>}
        </div>
      )}
    </Field>
  );
}
