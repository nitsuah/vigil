import { NextResponse } from 'next/server';

// ---------------------------------------------------------------------------
// JSON-RPC envelopes
// ---------------------------------------------------------------------------

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  method: string;
  params?: Record<string, unknown>;
  id?: string | number | null;
};

export function rpcError(id: unknown, code: number, message: string, status = 200): NextResponse {
  return NextResponse.json({ jsonrpc: '2.0', error: { code, message }, id: id ?? null }, { status });
}

export function rpcResult(id: unknown, result: unknown): NextResponse {
  return NextResponse.json({ jsonrpc: '2.0', result, id: id ?? null });
}
