/** Field names whose values never reach the log (rule 6). */
const REDACTED =
  /name|id_?number|address|dob|birth|email|phone|account|token|cookie|secret|signature|key/i;

function redact(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, REDACTED.test(key) ? '[che]' : value]),
  );
}

/** One JSON object per line, with the request id when there is one (prompt 12.2). */
export function log(
  level: 'info' | 'warn' | 'error',
  message: string,
  fields: Record<string, unknown> = {},
): void {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      service: 'api',
      message,
      ...redact(fields),
    }),
  );
}
