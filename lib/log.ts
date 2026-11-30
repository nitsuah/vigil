// Simple logger with debug gating via VIGIL_DEBUG or NODE_ENV
const isDebug = process.env.VIGIL_DEBUG === 'true' || process.env.NODE_ENV !== 'production';

/**
 * Errors become one string that starts with the message: Workers Logs showed
 * only the minified stack of a logged Error object. This also keeps request
 * details that API errors carry out of the logs.
 */
export function formatError(error: Error): string {
  const { code, status } = error as Error & { code?: unknown; status?: unknown };
  const tags = [code ? `code=${String(code)}` : '', status ? `status=${String(status)}` : ''].filter(Boolean).join(' ');
  const summary = `${error.name}: ${error.message}${tags ? ` (${tags})` : ''}`;
  const frames = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  return [summary, ...frames].join('\n');
}

const readable = (args: unknown[]) => args.map((arg) => (arg instanceof Error ? formatError(arg) : arg));

export function debug(...args: unknown[]) {
  if (isDebug) {
    // Prefix to make it obvious these are debug logs
    console.log('[DEBUG]', ...readable(args));
  }
}

export function info(...args: unknown[]) {
  console.log(...readable(args));
}

export function warn(...args: unknown[]) {
  console.warn(...readable(args));
}

export function error(...args: unknown[]) {
  console.error(...readable(args));
}

const logger = { debug, info, warn, error };
export default logger;
