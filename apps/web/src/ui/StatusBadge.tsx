import { TONE, type Tone } from './tone.js';

export function StatusBadge({ tone, label }: { tone: Tone; label: string }) {
  const style = TONE[tone];
  const Icon = style.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-medium ${style.box} ${style.text}`}
    >
      <Icon />
      {label}
    </span>
  );
}
