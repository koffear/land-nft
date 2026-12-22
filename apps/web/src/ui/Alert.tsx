import type { ReactNode } from 'react';
import { TONE, type Tone } from './tone.js';

export function Alert({
  tone,
  title,
  children,
}: {
  tone: Tone;
  title: string;
  children?: ReactNode;
}) {
  const style = TONE[tone];
  const Icon = style.icon;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-md border-l-4 p-4 ${style.box}`}
    >
      <span className={style.text}>
        <Icon />
      </span>
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-sm text-ink">{children}</div>}
      </div>
    </div>
  );
}
