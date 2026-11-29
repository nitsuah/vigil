import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, wrapMigration } from '../lib/db';
import { SCHEMA_MIGRATIONS } from '../lib/schema-migrations';

describe('wrapMigration', () => {
  it('wraps a statement in a DO block that ignores duplicate errors', () => {
    const sql = wrapMigration('ALTER TABLE repos ADD COLUMN x text', SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toMatch(/^[0-9a-f]{16}$/);
    expect(sql).toContain(`WHERE version = '${SCHEMA_VERSION}') THEN RETURN`);
    expect(sql).toContain('EXECUTE $vigil_stmt$ALTER TABLE repos ADD COLUMN x text$vigil_stmt$');
    expect(sql).toContain('duplicate_column OR duplicate_table OR duplicate_object');
  });

  it('no migration contains the dollar-quote tags or needs to run outside a transaction', () => {
    for (const statement of SCHEMA_MIGRATIONS) {
      expect(statement).not.toContain('$vigil_stmt$');
      expect(statement).not.toContain('$vigil_mig$');
      expect(statement.toUpperCase()).not.toContain('CONCURRENTLY');
    }
  });
});
