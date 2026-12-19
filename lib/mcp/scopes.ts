import type { Scope } from '@/lib/mcp-auth';

// ---------------------------------------------------------------------------
// Auth (scopes live in lib/mcp-auth.ts; every tool must be listed here)
// ---------------------------------------------------------------------------

/** Scope required per tool. A tool missing from this table is denied. */
export const TOOL_SCOPES: Record<string, readonly Scope[]> = {
  get_repo_health: ['repo:read'],
  list_tasks: ['repo:read'],
  list_repos: ['repo:read'],
  get_repo_details: ['repo:read'],
  get_portfolio_overview: ['portfolio:read'],
  search_repos: ['repo:read'],
  get_security_summary: ['security:read'],
  get_open_tasks: ['portfolio:read'],
  get_relationships: ['relationships:read'],
  propose_relationship: ['relationships:write'],
};
