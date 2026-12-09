const SENSITIVE_KEY_PATTERN = /(api[-_]?key|secret|token|password|authorization|credential)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    if (/AIza[0-9A-Za-z_-]{20,}/.test(value)) {
      return '[REDACTED_KEY]';
    }
    return value.length > 500 ? `${value.slice(0, 500)}...[truncated]` : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

export type LogLevel = 'INFO' | 'WARNING' | 'ERROR';

export function logEvent(
  severity: LogLevel,
  event: string,
  details?: Record<string, unknown>,
): void {
  const entry = {
    severity,
    timestamp: new Date().toISOString(),
    service: 'acta-backend',
    event,
    ...(details ? { details: sanitizeValue(details) } : {}),
  };
  const line = JSON.stringify(entry);
  if (severity === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}
