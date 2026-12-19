/**
 * Characterization of /api/mcp: the exact tool list, responses, auth checks,
 * SQL sent to the database and the route's export names. The snapshot was
 * recorded against the single-file route before it was split into lib/mcp/,
 * so any difference here is a behaviour change.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const log: unknown[] = [];
let respond: (sql: string) => unknown[] = () => [];
let transactionRows: unknown[][] = [[], [], [], [], []];

vi.mock('@/lib/db', () => ({
  getNeonClient: () =>
    Object.assign(
      (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join(' ? ').replace(/\s+/g, ' ').trim();
        log.push({ sql, values });
        const rows = respond(sql);
        return Promise.resolve(rows);
      },
      {
        transaction: async (queries: unknown[]) => {
          log.push({ transaction: queries.length });
          return transactionRows;
        },
      },
    ),
  ensureSchema: async () => {
    log.push('ensureSchema');
  },
}));
vi.mock('@/lib/log', () => ({
  default: {
    info: (...a: unknown[]) => log.push(['info', ...a.map(String)]),
    warn: (...a: unknown[]) => log.push(['warn', ...a.map(String)]),
    error: (...a: unknown[]) => log.push(['error', ...a.map(String)]),
    debug: () => {},
  },
}));

const ADMIN = 'admin-key-0123456789';
const NARROW = 'narrow-key-0123456789';
process.env.MCP_API_KEY = ADMIN;
process.env.MCP_SCOPED_KEYS = JSON.stringify([{ name: 'narrow', key: NARROW, scopes: ['repo:read'] }]);
delete process.env.MCP_CLIENT_IP_HEADER;

import * as route from '@/app/api/mcp/route';

// One line of JSON per top-level key or array item, to keep the snapshot file small.
expect.addSnapshotSerializer({
  test: (v) => v !== null && typeof v === 'object',
  serialize: (v) => Object.entries(v).map(([k, x]) => `${k}: ${JSON.stringify(x)}`).join(String.fromCharCode(10)),
});

let nextIp = 0;
type Opts = { token?: string | null; headers?: Record<string, string>; raw?: string; ip?: string | null };

async function send(body: unknown, opts: Opts = {}) {
  const { token = ADMIN, headers = {}, raw, ip = `10.9.0.${nextIp++}` } = opts;
  const res = await route.POST(
    new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(ip ? { 'x-nf-client-connection-ip': ip } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: raw ?? JSON.stringify(body),
    }) as never,
  );
  const text = await res.text();
  return { status: res.status, body: text };
}

const call = (name: string, args?: unknown, opts?: Opts) =>
  send({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }, opts);

async function record(name: string, args?: unknown, opts?: Opts) {
  log.length = 0;
  const response = await call(name, args, opts);
  const logged = log.map((entry) =>
    Array.isArray(entry) ? entry.map((v) => String(v).replace(/ip=10\.9\.0\.\d+/, 'ip=X')) : entry,
  );
  return { response, log: logged };
}

const REPO = {
  id: 'r1', name: 'alpha', full_name: 'o/alpha', url: 'https://github.com/o/alpha', health_score: 85,
  health_profile: null, tier: 't1', ci_status: 'passing', language: 'TypeScript', repo_type: 'web-app',
  description: 'first', open_prs: 2, open_issues_count: 3, last_commit_date: '2026-01-01',
  vuln_alert_count: 4, vuln_critical_count: 1, vuln_high_count: 2, is_hidden: false, topics: ['a'],
  has_security_policy: false, dependabot_alerts_enabled: true, code_scanning_enabled: null,
  secret_scanning_enabled: false, secret_scanning_alert_count: 1, code_scanning_alert_count: 5,
  private_vuln_reporting_enabled: undefined, has_security_advisories: true,
};
const BARE = {
  id: 'r2', name: 'beta', full_name: 'o/beta', url: 'https://github.com/o/beta', health_score: null,
  ci_status: null, language: null, repo_type: 'tool', tier: null, description: null,
};
const TASKS = [
  { repo: 'alpha', full_name: 'o/alpha', repo_url: null, title: 'one', status: 'todo', priority: 'P1', owner: 'sam', section: 'S', subsection: null },
  { repo: 'beta', full_name: 'o/beta', title: 'two', status: 'in-progress', priority: null },
  { repo: 'beta', full_name: 'o/beta', title: 'three', status: 'done', section: 'T', subsection: 'U' },
];
const EDGE = {
  id: 'e1', source: 'o/alpha', target: 'o/beta', kind: 'calls', context: 'alpha calls the beta API',
  evidence: 'package.json', status: 'proposed', origin: 'agent',
};
const PROPOSAL = {
  source: 'alpha', target: 'o/beta', kind: 'calls', context: 'alpha calls the beta API', evidence: 'package.json',
};

beforeEach(() => {
  respond = () => [];
  transactionRows = [[], [], [], [], []];
});

describe('MCP route surface', () => {
  it('exports the same names', () => {
    expect(Object.keys(route).sort()).toMatchSnapshot();
    expect(route.dynamic).toBe('force-dynamic');
    expect(route.runtime).toBe('nodejs');
  });

  it('has the same tool scopes, in order', () => {
    expect(route.TOOL_SCOPES).toMatchSnapshot();
  });

  it('serves the same discovery document', async () => {
    const res = await route.GET();
    expect(res.status).toBe(200);
    const { tools, ...doc } = await res.json();
    expect(doc).toMatchSnapshot();
    expect(tools).toMatchSnapshot();
    const sse = await route.GET(new Request('http://localhost/api/mcp', { headers: { Accept: 'text/event-stream' } }) as never);
    expect([sse.status, sse.headers.get('allow'), await sse.text()]).toMatchSnapshot();
  });

  it('lists the same tools', async () => {
    const res = await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const { result, ...envelope } = JSON.parse(res.body);
    expect(envelope).toMatchSnapshot();
    expect(Object.keys(result)).toEqual(['tools']);
    expect(result.tools).toMatchSnapshot();
  });
});

describe('MCP protocol', () => {
  it.each(['2025-06-18', '2025-03-26', '2024-11-05', '1999-01-01', undefined])('initialize %s', async (v) => {
    expect(await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: v } })).toMatchSnapshot();
  });

  it('handles ping, notifications, bad ids, bad bodies and unknown methods', async () => {
    expect([
      await send({ jsonrpc: '2.0', id: 'a', method: 'ping' }),
      await send({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      await send({ jsonrpc: '2.0', method: 'ping' }),
      await send({ jsonrpc: '2.0', id: null, method: 'ping' }),
      await send({ jsonrpc: '2.0', id: 1, method: 'nope' }),
      await send(null, { raw: '{not json' }),
      await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, { headers: { 'mcp-protocol-version': 'bad' } }),
      await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, { headers: { 'mcp-protocol-version': '2025-06-18' } }),
      await send({ jsonrpc: '2.0', id: 1, method: 'tools/call' }),
    ]).toMatchSnapshot();
  });
});

describe('MCP auth', () => {
  it('rejects missing and wrong keys', async () => {
    expect([
      await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { token: null }),
      await send({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { token: 'wrong' }),
    ]).toMatchSnapshot();
  });

  it('applies per-tool scopes to a repo:read key', async () => {
    const out: Record<string, unknown> = {};
    for (const tool of [...Object.keys(route.TOOL_SCOPES), 'nope', 'toString']) {
      out[tool] = await call(tool, {}, { token: NARROW });
    }
    expect(out).toMatchSnapshot();
  });

  it.each([
    ['valid key', ADMIN, '10.8.0.1', 61],
    ['bad key', 'wrong', '10.8.0.2', 11],
    ['valid key without address', ADMIN, null, 21],
    ['bad key without address', 'wrong', null, 6],
  ])('rate limits: %s', async (_label, token, ip, count) => {
    const results = [];
    for (let i = 0; i < count; i++) results.push(await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, { token, ip }));
    expect(results.slice(-2)).toMatchSnapshot();
  });
});

describe('MCP tools', () => {
  it('get_repo_health', async () => {
    const missing = await record('get_repo_health', {});
    const unknown = await record('get_repo_health', { name: 'zzz' });
    respond = () => [REPO];
    const full = await record('get_repo_health', { name: 'alpha' });
    respond = () => [BARE];
    const bare = await record('get_repo_health', { name: 'beta' });
    expect({ missing, unknown, full, bare }).toMatchSnapshot();
  });

  it('list_tasks', async () => {
    const missing = await record('list_tasks');
    respond = () => TASKS;
    expect({
      missing,
      all: await record('list_tasks', { name: 'alpha' }),
      filtered: await record('list_tasks', { name: 'alpha', status: 'todo' }),
    }).toMatchSnapshot();
  });

  it('list_repos', async () => {
    respond = () => [REPO, BARE];
    const out = [];
    for (const args of [
      {}, { min_health: 50 }, { language: 'typescript' }, { type: 'tool' }, { has_vulns: true },
      { has_vulns: false }, { tier: 't1' }, { tier: 'untiered' }, { tier: 'bogus' }, { tier: 5 },
    ]) {
      out.push(await record('list_repos', args));
    }
    expect(out).toMatchSnapshot();
  });

  it('get_repo_details', async () => {
    const missing = await record('get_repo_details', {});
    const unknown = await record('get_repo_details', { name: 'zzz' });
    respond = () => [REPO];
    transactionRows = [
      TASKS,
      [{ title: 'q', status: 'planned' }, { title: 'r', status: 'in-progress' }, { title: 's', status: 'completed' }],
      [{ doc_type: 'readme', exists: true, health_state: 'healthy' }],
      [{ practice_type: 'ci', status: 'healthy' }, { practice_type: 'x', status: 'missing' }],
      [{ standard_type: 'license', status: 'healthy' }],
    ];
    const full = await record('get_repo_details', { name: 'alpha' });
    respond = () => [BARE];
    transactionRows = [[], Array.from({ length: 100 }, () => ({ status: 'planned' })), [], [], []];
    const truncated = await record('get_repo_details', { name: 'beta' });
    expect({ missing, unknown, full, truncated }).toMatchSnapshot();
  });

  it('get_portfolio_overview', async () => {
    const empty = await record('get_portfolio_overview');
    respond = () => [REPO, BARE];
    expect({ empty, full: await record('get_portfolio_overview') }).toMatchSnapshot();
  });

  it('search_repos', async () => {
    const missing = await record('search_repos', { query: '   ' });
    respond = () => [REPO, BARE];
    expect({ missing, found: await record('search_repos', { query: ' A_%\\b ' }) }).toMatchSnapshot();
  });

  it('get_security_summary', async () => {
    const unknown = await record('get_security_summary', { name: 'zzz' });
    respond = () => [REPO];
    const single = await record('get_security_summary', { name: ' alpha ' });
    respond = () => [REPO, BARE];
    const portfolio = await record('get_security_summary', {});
    expect({ unknown, single, portfolio }).toMatchSnapshot();
  });

  it('get_open_tasks', async () => {
    const invalid = await record('get_open_tasks', { priority: 'P9' });
    const badType = await record('get_open_tasks', { repos: 5 });
    respond = () => TASKS.slice(0, 2);
    expect({
      invalid,
      badType,
      all: await record('get_open_tasks', {}),
      filtered: await record('get_open_tasks', { repos: ['alpha'], priority: ['P1'], status: 'todo', owner: 'sa', limit: 1 }),
    }).toMatchSnapshot();
  });

  it('get_relationships', async () => {
    respond = (sql) => (sql.includes('FROM repo_relationships') ? [EDGE, { ...EDGE, id: 'e2', status: 'confirmed' }] : [REPO, BARE]);
    const out = [];
    for (const args of [
      {}, { repo: 'alpha' }, { repo: 'zzz' }, { repo: '' }, { kind: 'calls', status: 'confirmed' },
      { kind: 'bogus' }, { status: 'bogus' },
    ]) {
      out.push(await record('get_relationships', args));
    }
    expect(out).toMatchSnapshot();
  });

  it('propose_relationship', async () => {
    let status = 'proposed';
    respond = (sql) => (sql.startsWith('INSERT') ? [{ ...EDGE, status, created: true }] : [REPO, BARE]);
    const proposed = await record('propose_relationship', PROPOSAL);
    status = 'confirmed';
    const confirmed = await record('propose_relationship', PROPOSAL);
    const invalid = await record('propose_relationship', { ...PROPOSAL, evidence: '' });
    const untracked = await record('propose_relationship', { ...PROPOSAL, source: 'x/y', target: 'z/w' });
    expect({ proposed, confirmed, invalid, untracked }).toMatchSnapshot();
  });

  it('reports database failures as internal errors', async () => {
    respond = () => {
      throw new Error('db down');
    };
    const out: Record<string, unknown> = {};
    for (const tool of Object.keys(route.TOOL_SCOPES)) {
      out[tool] = await record(tool, tool === 'propose_relationship' ? PROPOSAL : { name: 'alpha', query: 'a' });
    }
    expect(out).toMatchSnapshot();
  });
});
