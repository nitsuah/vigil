/**
 * Vigil MCP Server — exposes repo intelligence as MCP tools.
 *
 * Transport: HTTP JSON-RPC 2.0 (MCP 2024-11-05 through 2025-06-18; Streamable HTTP, JSON-only)
 * Auth:      Authorization: Bearer <MCP_API_KEY | scoped key>; per-tool scopes in TOOL_SCOPES (docs/MCP.md)
 * Rate limit: 60 req/min per IP (in-memory, resets on cold start)
 *
 * Tools
 *   get_repo_health        — health score, CI, vulns, activity for one repo
 *   list_tasks             — tasks for one repo, optional status filter
 *   list_repos             — list all repos with health scores and key metrics
 *   get_repo_details       — full details: tasks, roadmap, docs, practices
 *   get_portfolio_overview — cross-repo aggregate: health, CI, security
 *   search_repos           — search by name, description, or language
 *   get_security_summary   — security posture for one repo or the whole portfolio
 *   get_open_tasks         — open TASKS.md work across every tracked repo, by priority
 *   get_relationships      — durable cross-repo edges (who uses whom, and how)
 *   propose_relationship   — agent-recognized edge; lands as "proposed" until a person confirms it
 *
 * Streamable HTTP: JSON responses only (no SSE stream), so `claude mcp add
 * --transport http` works directly. Notifications get 202, GET with
 * `Accept: text/event-stream` gets 405. See docs/MCP.md.
 *
 * Tool definitions, handlers, scopes and helpers live in lib/mcp/; this file
 * keeps the HTTP side: rate limits, auth and JSON-RPC dispatch.
 */

import { NextRequest, NextResponse } from 'next/server';
import logger from '@/lib/log';
import { RateLimiter, RATE_LIMIT, AUTH_FAILURE_LIMIT, SHARED_RATE_LIMIT, SHARED_AUTH_FAILURE_LIMIT, UNKNOWN_CLIENT, trustedClientIp } from '@/lib/mcp-rate-limit';
import { resolveScopes, hasScopes } from '@/lib/mcp-auth';
import { TOOL_SCOPES } from '@/lib/mcp/scopes';
import { TOOLS } from '@/lib/mcp/tool-definitions';
import { InvalidParamsError, ToolCallError, type Row } from '@/lib/mcp/helpers';
import { rpcError, rpcResult, type JsonRpcRequest } from '@/lib/mcp/rpc';
import { getRepoHealth, listTasks, listRepos, getRepoDetails, searchRepos } from '@/lib/mcp/tools/repos';
import { getPortfolioOverview, getSecuritySummary, getOpenTasks } from '@/lib/mcp/tools/portfolio';
import { getRelationships, proposeRelationship } from '@/lib/mcp/tools/relationships';

export { TOOL_SCOPES };

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SERVER_VERSION = '0.4.0';
/** Newest first; initialize echoes the client's version when we support it. */
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
const FALLBACK_PROTOCOL_VERSION = '2024-11-05';

// ---------------------------------------------------------------------------
// Rate limiting (in-memory per instance; see lib/mcp-rate-limit.ts)
// ---------------------------------------------------------------------------

const rateLimiter = new RateLimiter(RATE_LIMIT);
const authFailureLimiter = new RateLimiter(AUTH_FAILURE_LIMIT);
// Callers without a trustworthy client address all land here, under tighter caps.
const sharedRateLimiter = new RateLimiter(SHARED_RATE_LIMIT);
const sharedAuthFailureLimiter = new RateLimiter(SHARED_AUTH_FAILURE_LIMIT);

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/mcp — capability discovery. A Streamable HTTP client probing for a
 * server-sent event stream (Accept: text/event-stream) gets 405: we only speak
 * JSON responses to POST.
 */
export async function GET(req?: NextRequest) {
  if (req?.headers.get('accept')?.includes('text/event-stream')) {
    return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } });
  }
  return NextResponse.json({
    name:            'vigil-mcp',
    version:         SERVER_VERSION,
    protocolVersion: FALLBACK_PROTOCOL_VERSION,
    supportedProtocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
    description:     'Vigil repo intelligence as MCP tools — portfolio health, task tracking, security posture, and roadmap status',
    tools:           TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    auth:            'Authorization: Bearer <MCP_API_KEY env var, or a scoped key from MCP_SCOPED_KEYS>',
    rateLimit:       `${RATE_LIMIT} requests / minute per client address`,
    endpoint:        'POST /api/mcp',
    context_endpoint: 'GET /api/context (needs a signed-in session or a bearer key; Bearer with repo:read — ?repo=<name>; Bearer with portfolio:read — full portfolio; a valid key lacking the scope gets 403)',
  });
}

/** POST /api/mcp — JSON-RPC 2.0 handler */
export async function POST(req: NextRequest) {
  const ip = trustedClientIp(req.headers, (m) => logger.warn(m));
  const shared = ip === UNKNOWN_CLIENT;

  // Authenticate first so bad credentials are throttled on their own bucket
  // and cannot spend a legitimate client's allowance.
  const granted = resolveScopes(req.headers.get('authorization'));
  if (!granted) {
    if (!(shared ? sharedAuthFailureLimiter : authFailureLimiter).hit(ip)) {
      return rpcError(null, -32029, 'Rate limit exceeded', 429);
    }
    return rpcError(null, -32001, 'Unauthorized — set Authorization: Bearer <MCP_API_KEY>', 401);
  }
  if (!(shared ? sharedRateLimiter : rateLimiter).hit(ip)) {
    return rpcError(null, -32029, `Rate limit exceeded (${shared ? SHARED_RATE_LIMIT : RATE_LIMIT} req/min)`, 429);
  }

  // Streamable HTTP: a present-but-unsupported MCP-Protocol-Version is a 400;
  // an absent header stays on the compatibility path.
  const headerVersion = req.headers.get('mcp-protocol-version');
  if (headerVersion !== null && !(SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(headerVersion)) {
    return rpcError(null, -32602, `Unsupported MCP-Protocol-Version "${headerVersion}"`, 400);
  }

  let body: JsonRpcRequest;
  try {
    body = await req.json();
  } catch {
    return rpcError(null, -32700, 'Parse error — body must be JSON-RPC 2.0');
  }

  const { method, params = {}, id } = body;

  // An explicit null id is not a notification (MCP ids are strings or numbers).
  if (id === null) {
    return rpcError(null, -32600, 'Invalid Request — id must be a string or number');
  }
  // JSON-RPC notifications (id omitted, e.g. notifications/initialized) get no body.
  if (id === undefined) {
    if (typeof method === 'string' && method.startsWith('notifications/')) {
      return new NextResponse(null, { status: 202 });
    }
  }

  try {
    switch (method) {
      case 'initialize': {
        const requested = String(params.protocolVersion ?? '');
        const protocolVersion = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
          ? requested
          : FALLBACK_PROTOCOL_VERSION;
        return rpcResult(id, {
          protocolVersion,
          capabilities:    { tools: {} },
          serverInfo:      { name: 'vigil-mcp', version: SERVER_VERSION },
        });
      }

      case 'ping':
        return rpcResult(id, {});

      case 'tools/list':
        return rpcResult(id, { tools: TOOLS });

      case 'tools/call': {
        const toolName = String(params.name ?? '');
        const toolArgs = (params.arguments ?? {}) as Row;

        // Per-tool authorization: unknown tools and tools without a scope entry are denied.
        const required = TOOL_SCOPES[toolName];
        if (!Object.hasOwn(TOOL_SCOPES, toolName) || !TOOLS.some(t => t.name === toolName)) {
          return rpcError(id, -32601, `Unknown tool: "${toolName}"`);
        }
        if (!hasScopes(granted, required)) {
          return rpcError(id, -32003, `Forbidden — tool "${toolName}" requires scope: ${required.join(', ')}`, 403);
        }

        let text: string;
        switch (toolName) {
          case 'get_repo_health':        text = await getRepoHealth(toolArgs);       break;
          case 'list_tasks':             text = await listTasks(toolArgs);            break;
          case 'list_repos':             text = await listRepos(toolArgs);            break;
          case 'get_repo_details':       text = await getRepoDetails(toolArgs);       break;
          case 'get_portfolio_overview': text = await getPortfolioOverview();         break;
          case 'search_repos':           text = await searchRepos(toolArgs);          break;
          case 'get_security_summary':   text = await getSecuritySummary(toolArgs);   break;
          case 'get_open_tasks':         text = await getOpenTasks(toolArgs);         break;
          case 'get_relationships':      text = await getRelationships(toolArgs);     break;
          case 'propose_relationship':   text = await proposeRelationship(toolArgs);  break;
          default:
            return rpcError(id, -32601, `Unknown tool: "${toolName}"`);
        }

        logger.info(`[MCP] tools/call ${toolName} (ip=${ip})`);
        return rpcResult(id, { content: [{ type: 'text', text }] });
      }

      default:
        return rpcError(id, -32601, `Method not found: "${method}"`);
    }
  } catch (error) {
    if (error instanceof InvalidParamsError) return rpcError(id, -32602, error.message);
    if (error instanceof ToolCallError) {
      return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify({ error: error.message }) }], isError: true });
    }
    logger.warn('[MCP] Tool error:', error);
    return rpcError(id, -32603, error instanceof Error ? error.message : 'Internal error');
  }
}
