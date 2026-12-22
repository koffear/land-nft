import type { ReactElement } from 'react';

/** Decorative only: every icon sits next to text that says the same thing. */
function Icon({ path }: { path: string }): ReactElement {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

export const CheckIcon = () => <Icon path="M20 6 9 17l-5-5" />;
export const ClockIcon = () => <Icon path="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />;
export const AlertIcon = () => (
  <Icon path="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
);
export const InfoIcon = () => (
  <Icon path="M12 16v-4m0-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
);
export const CrossIcon = () => <Icon path="M18 6 6 18M6 6l12 12" />;
