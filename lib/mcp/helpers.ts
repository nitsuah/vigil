// ---------------------------------------------------------------------------
// Helpers shared by the MCP tool handlers and the route
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export function securityDisplayStatus(value: unknown): boolean | 'unknown' {
  return typeof value === 'boolean' ? value : 'unknown';
}

/** Bad or missing tool arguments → JSON-RPC -32602 (Invalid params). */
export class InvalidParamsError extends Error {}

/** The tool ran but the call failed (e.g. unknown repo) → result with isError: true. */
export class ToolCallError extends Error {}
