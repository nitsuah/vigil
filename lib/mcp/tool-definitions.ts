import { REPO_TIER_IDS } from '@/lib/repo-tier';
import { DEFAULT_ROLLUP_LIMIT, MAX_ROLLUP_LIMIT } from '@/lib/task-rollup';
import { KIND_NAMES, RELATIONSHIP_KINDS, CONTEXT_MIN, CONTEXT_MAX } from '@/lib/relationships';

// ---------------------------------------------------------------------------
// Tool definitions (order is part of the API: tools/list returns it as is)
// ---------------------------------------------------------------------------

export const TOOLS = [
  {
    name: 'get_repo_health',
    description:
      'Returns health score (0-100), CI status, vulnerability counts, and activity metrics for a tracked repository.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Repository name (e.g. "vigil") or full name (e.g. "nitsuah/vigil")',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'list_tasks',
    description: 'Lists tasks for a tracked repository. Optionally filter by status.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Repository name or full name',
        },
        status: {
          type: 'string',
          enum: ['todo', 'in-progress', 'done'],
          description: 'Filter by status (optional — omit for all tasks)',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'list_repos',
    description:
      'Lists all tracked repositories with health scores, CI status, language, and open PR/issue counts. Supports optional filters.',
    inputSchema: {
      type: 'object',
      properties: {
        min_health: {
          type: 'number',
          description: 'Only return repos with health score ≥ this value (0-100)',
        },
        language: {
          type: 'string',
          description: 'Filter by primary language (case-insensitive)',
        },
        type: {
          type: 'string',
          enum: ['web-app', 'game', 'tool', 'library', 'bot', 'research', 'other'],
          description: 'Filter by repo type',
        },
        has_vulns: {
          type: 'boolean',
          description: 'true = only repos with open vulnerability alerts; false = only clean repos',
        },
        tier: {
          type: 'string',
          enum: [...REPO_TIER_IDS, 'untiered'],
          description: 'Filter by user-assigned importance tier (T1 = most critical), or "untiered"',
        },
      },
    },
  },
  {
    name: 'get_repo_details',
    description:
      'Returns full details for a repository: tasks, roadmap items, documentation status, best practices, and community standards.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Repository name or full name (owner/repo)',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_portfolio_overview',
    description:
      'Returns a cross-repository portfolio summary: aggregate health distribution, CI pass rate, security posture, and repos needing attention. No arguments required.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'search_repos',
    description: 'Search tracked repositories by name, description, or primary language.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search term matched against repo name, description, and language',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_security_summary',
    description:
      'Returns security posture (vulnerability counts, secret scanning, code scanning, policy status). Omit "name" for portfolio-wide summary.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Repository name for single-repo view (omit for portfolio-wide)',
        },
      },
    },
  },
  {
    name: 'get_open_tasks',
    description:
      'Cross-repo rollup of open (todo + in-progress) TASKS.md items across every tracked repository, ' +
      'sorted by priority (P0 first), with repo, status, priority, owner, and section. ' +
      'Use this to answer "what should I work on next?" across the portfolio. ' +
      'Returns counts by priority and by repo for all matches, plus up to `limit` items.',
    inputSchema: {
      type: 'object',
      properties: {
        repos: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only these repos (name or owner/repo). Omit for all tracked repos.',
        },
        priority: {
          type: 'array',
          items: { type: 'string', enum: ['P0', 'P1', 'P2', 'P3', 'none'] },
          description: 'Only these priorities; "none" = tasks with no priority tag. Omit for all.',
        },
        status: {
          type: 'string',
          enum: ['todo', 'in-progress'],
          description: 'Only this status (omit for both)',
        },
        owner: {
          type: 'string',
          description: 'Case-insensitive substring match on the task owner (from an "- Owner:" sub-bullet)',
        },
        limit: {
          type: 'number',
          description: `Max items returned (default ${DEFAULT_ROLLUP_LIMIT}, max ${MAX_ROLLUP_LIMIT}); counts always cover every match`,
        },
      },
    },
  },
  {
    name: 'get_relationships',
    description:
      'Durable, directed cross-repo relationships: how one repo actually uses another (calls its API, ' +
      'depends on it, deploys it, ...), each with a one-line context and optional evidence. Use before ' +
      'changing a repo to see what depends on it. "confirmed" edges were checked by a person; "proposed" ' +
      'ones came from agents or imports and are unverified. Kinds: ' +
      KIND_NAMES.map((k) => `${k} (${RELATIONSHIP_KINDS[k]})`).join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        repo:   { type: 'string', description: 'Only edges touching this repo (name or owner/repo). Omit for all.' },
        kind:   { type: 'string', enum: KIND_NAMES, description: 'Only this kind' },
        status: { type: 'string', enum: ['proposed', 'confirmed'], description: 'Only this status (omit for both)' },
      },
    },
  },
  {
    name: 'propose_relationship',
    description:
      'Record a cross-repo relationship you have evidence for, e.g. a package.json dependency, an API ' +
      'or MCP URL in config, a deploy script. It lands as "proposed" until a person confirms it in the ' +
      'PMO view; proposing the same (source, target, kind) again refines a proposal but never rewrites ' +
      'a confirmed edge. Do not propose edges from shared language, topics or repo type: those are not ' +
      'relationships. Direction matters: source is the repo that uses target.',
    inputSchema: {
      type: 'object',
      required: ['source', 'target', 'kind', 'context', 'evidence'],
      properties: {
        source:   { type: 'string', description: 'The repo that uses the other (tracked name or owner/repo)' },
        target:   { type: 'string', description: 'The repo being used (owner/repo; may be untracked)' },
        kind:     { type: 'string', enum: KIND_NAMES, description: 'How source uses target' },
        context:  { type: 'string', description: `${CONTEXT_MIN}-${CONTEXT_MAX} chars: what the usage is and why it matters` },
        evidence: { type: 'string', description: 'File path, URL or PR that shows the usage' },
      },
    },
  },
] as const;
