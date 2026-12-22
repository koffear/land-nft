import { formatVnd } from '@land/domain';

const DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const DATE = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** dd/MM/yyyy HH:mm in Vietnam time, whatever the viewer's own time zone (prompt 11.2). */
export function formatDateTime(iso: string): string {
  const parts = Object.fromEntries(
    DATE_TIME.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
  );
  return `${parts.day ?? ''}/${parts.month ?? ''}/${parts.year ?? ''} ${parts.hour ?? ''}:${parts.minute ?? ''}`;
}

export function formatDate(isoOrDay: string): string {
  return DATE.format(new Date(isoOrDay.length === 10 ? `${isoOrDay}T00:00:00+07:00` : isoOrDay));
}

/** Amounts travel as decimal strings; this is the one place they become text for people. */
export function money(amount: string | bigint): string {
  return formatVnd(typeof amount === 'bigint' ? amount : BigInt(amount));
}

export function area(m2: string): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(Number(m2))} m²`;
}
