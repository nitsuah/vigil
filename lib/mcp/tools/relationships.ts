import { getNeonClient, ensureSchema } from '@/lib/db';
import {
  KIND_NAMES, RelationshipValidationError, describeRelationship, listRelationships, parseRelationshipInput,
  resolveEndpoint, upsertRelationship, type RelationshipKind,
} from '@/lib/relationships';
import { InvalidParamsError, type Row } from '@/lib/mcp/helpers';

// ---------------------------------------------------------------------------
// Tool handlers: cross-repo relationships
// ---------------------------------------------------------------------------

export async function getRelationships(args: Row): Promise<string> {
  const db = getNeonClient();
  await ensureSchema(db);
  let repo: string | undefined;
  if (args.repo !== undefined) {
    const known = await db`SELECT name, full_name FROM repos WHERE (is_hidden = FALSE OR is_hidden IS NULL)` as Array<{ name: string; full_name: string }>;
    try {
      repo = resolveEndpoint(args.repo, known, 'repo');
    } catch (error) {
      throw new InvalidParamsError(error instanceof Error ? error.message : 'Invalid repo');
    }
  }
  if (args.kind !== undefined && !KIND_NAMES.includes(args.kind as RelationshipKind)) {
    throw new InvalidParamsError(`kind must be one of: ${KIND_NAMES.join(', ')}`);
  }
  if (args.status !== undefined && args.status !== 'proposed' && args.status !== 'confirmed') {
    throw new InvalidParamsError('status must be "proposed" or "confirmed"');
  }
  const rows = await listRelationships(db, {
    repos: repo ? [repo] : undefined,
    kind: args.kind as RelationshipKind | undefined,
    status: args.status as 'proposed' | 'confirmed' | undefined,
  });
  return JSON.stringify({
    relationships: rows.map((r) => ({
      id: r.id, source: r.source, target: r.target, kind: r.kind, context: r.context,
      evidence: r.evidence, status: r.status, origin: r.origin, summary: describeRelationship(r),
    })),
    count: rows.length,
    filters_applied: { repo: repo ?? null, kind: args.kind ?? null, status: args.status ?? null },
  });
}

export async function proposeRelationship(args: Row): Promise<string> {
  const db = getNeonClient();
  await ensureSchema(db);
  const known = await db`SELECT name, full_name FROM repos WHERE (is_hidden = FALSE OR is_hidden IS NULL)` as Array<{ name: string; full_name: string }>;
  let input;
  try {
    input = parseRelationshipInput(args, known, { requireEvidence: true });
  } catch (error) {
    if (error instanceof RelationshipValidationError) throw new InvalidParamsError(error.message);
    throw error;
  }
  const trackedNames = new Set(known.map((r) => r.full_name.toLowerCase()));
  if (!trackedNames.has(input.source) && !trackedNames.has(input.target)) {
    throw new InvalidParamsError('at least one of source/target must be a tracked repo');
  }
  const { relationship, created } = await upsertRelationship(db, input, 'agent', 'mcp');
  return JSON.stringify({
    created,
    relationship: {
      id: relationship.id, source: relationship.source, target: relationship.target, kind: relationship.kind,
      context: relationship.context, evidence: relationship.evidence, status: relationship.status,
    },
    note: relationship.status === 'confirmed'
      ? 'This edge was already confirmed by a person; its wording was left unchanged.'
      : 'Recorded as proposed; a person confirms or rejects it in the PMO view.',
  });
}
