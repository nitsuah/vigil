// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { getGitHubAuthorizationUrl, getOrgAuthHelpText } from '@/lib/oauth-config';
import { rpcError, rpcResult } from '@/lib/mcp/rpc';
import { securityDisplayStatus, InvalidParamsError, ToolCallError } from '@/lib/mcp/helpers';

describe('lib/oauth-config', () => {
  it('getGitHubAuthorizationUrl() starts with expected URL', () => {
    const url = getGitHubAuthorizationUrl();
    expect(url).toMatch(/^https:\/\/github\.com\/settings\/connections\/applications\//);
  });

  it('getOrgAuthHelpText contains org name twice and the auth URL', () => {
    const org = 'acme';
    const text = getOrgAuthHelpText(org);
    const url = getGitHubAuthorizationUrl();

    // org name appears at least twice
    const matches = text.match(new RegExp(org, 'g'));
    expect(matches).not.toBeNull();
    expect((matches?.length ?? 0)).toBeGreaterThanOrEqual(2);

    // contains the auth URL
    expect(text).toContain(url);
  });
});

describe('lib/mcp/rpc', () => {
  it('rpcError returns correct JSON-RPC error envelope with id', async () => {
    const res = rpcError(1, -32602, 'bad');
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({
      jsonrpc: '2.0',
      error: { code: -32602, message: 'bad' },
      id: 1,
    });
  });

  it('rpcError with undefined id yields id: null', async () => {
    const res = rpcError(undefined, -32602, 'bad');
    const json = await res.json();
    expect(json.id).toBeNull();
  });

  it('rpcError honours custom status argument', async () => {
    const res = rpcError(1, -32602, 'bad', 400);
    expect(res.status).toBe(400);
  });

  it('rpcResult returns correct JSON-RPC result envelope with id', async () => {
    const res = rpcResult('x', { ok: true });
    const json = await res.json();
    expect(json).toEqual({
      jsonrpc: '2.0',
      result: { ok: true },
      id: 'x',
    });
  });

  it('rpcResult with undefined id yields id: null', async () => {
    const res = rpcResult(undefined, { ok: true });
    const json = await res.json();
    expect(json.id).toBeNull();
  });
});

describe('lib/mcp/helpers', () => {
  it('securityDisplayStatus returns true for true', () => {
    expect(securityDisplayStatus(true)).toBe(true);
  });

  it('securityDisplayStatus returns false for false', () => {
    expect(securityDisplayStatus(false)).toBe(false);
  });

  it('securityDisplayStatus returns "unknown" for non-boolean values', () => {
    expect(securityDisplayStatus('yes')).toBe('unknown');
    expect(securityDisplayStatus(null)).toBe('unknown');
    expect(securityDisplayStatus(undefined)).toBe('unknown');
    expect(securityDisplayStatus(1)).toBe('unknown');
    expect(securityDisplayStatus({})).toBe('unknown');
  });

  it('InvalidParamsError is instance of Error and InvalidParamsError', () => {
    const err = new InvalidParamsError('m');
    expect(err instanceof Error).toBe(true);
    expect(err instanceof InvalidParamsError).toBe(true);
  });

  it('ToolCallError is instance of Error and ToolCallError', () => {
    const err = new ToolCallError('m');
    expect(err instanceof Error).toBe(true);
    expect(err instanceof ToolCallError).toBe(true);
  });

  it('InvalidParamsError and ToolCallError are not instances of each other', () => {
    const err1 = new InvalidParamsError('m');
    const err2 = new ToolCallError('m');
    expect(err1 instanceof ToolCallError).toBe(false);
    expect(err2 instanceof InvalidParamsError).toBe(false);
  });
});