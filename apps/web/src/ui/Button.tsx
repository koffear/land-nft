import type { ButtonHTMLAttributes } from 'react';

const VARIANT = {
  primary: 'bg-accent text-white hover:bg-accent-strong',
  secondary: 'border border-line bg-surface text-ink hover:bg-page',
  danger: 'bg-danger text-white hover:brightness-90',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANT;
  busy?: boolean;
}

/** At least 44 px tall; while busy it stays focusable, announces the wait and ignores clicks. */
export function Button({
  variant = 'primary',
  busy = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={busy}
      disabled={disabled === true || busy}
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md px-4 py-2 font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${VARIANT[variant]} ${className}`}
      {...rest}
    >
      {busy ? 'Đang xử lý…' : children}
    </button>
  );
}
