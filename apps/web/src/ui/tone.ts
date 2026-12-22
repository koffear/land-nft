import type { ReactElement } from 'react';
import { AlertIcon, CheckIcon, ClockIcon, CrossIcon, InfoIcon } from './icons.js';

export type Tone = 'info' | 'ok' | 'warn' | 'danger' | 'waiting';

/** Colour plus an icon for every tone, so a state never depends on colour alone (WCAG 1.4.1). */
export const TONE: Record<Tone, { box: string; text: string; icon: () => ReactElement }> = {
  info: { box: 'border-accent bg-accent-soft', text: 'text-accent-strong', icon: InfoIcon },
  ok: { box: 'border-ok bg-ok-soft', text: 'text-ok', icon: CheckIcon },
  warn: { box: 'border-warn bg-warn-soft', text: 'text-warn', icon: AlertIcon },
  danger: { box: 'border-danger bg-danger-soft', text: 'text-danger', icon: CrossIcon },
  waiting: { box: 'border-line bg-surface', text: 'text-ink-muted', icon: ClockIcon },
};
