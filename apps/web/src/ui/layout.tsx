import { type ReactNode, useEffect, useId } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} — Cổng giao dịch đất đai (mô phỏng)`;
  }, [title]);
  return (
    <header className="mb-6 space-y-2">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children && <div className="max-w-prose text-ink-muted">{children}</div>}
    </header>
  );
}

export function Section({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-line-soft bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-xl font-semibold">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Label–value pairs that stack on a phone and sit side by side from 640 px. */
export function Facts({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="divide-y divide-line-soft">
      {items.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr] sm:gap-4">
          <dt className="text-ink-muted">{label}</dt>
          <dd className="min-w-0 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Hashes and transaction ids stay out of the way of people who do not need them (prompt 11.2). */
export function TechnicalDetails({ children }: { children: ReactNode }) {
  return (
    <details className="rounded-md border border-line-soft p-3 text-sm">
      <summary className="min-h-11 cursor-pointer content-center font-medium">
        Chi tiết kỹ thuật
      </summary>
      <div className="mt-2 space-y-1 font-mono break-all text-ink-muted">{children}</div>
    </details>
  );
}
