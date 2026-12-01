/** Writing to D1 within its limits. Only structural types are used so the code also runs under Node tests. */
import type { Database, Statement } from './popularity';

/** D1 binds at most this many values per statement (https://developers.cloudflare.com/d1/platform/limits/). */
export const D1_MAX_BOUND_PARAMETERS = 100;

/** Multi-row INSERTs of `rows` into `columns`, as many statements as the bound-parameter limit needs; `conflict` follows the VALUES. */
export function insertRows(db: Database, table: string, columns: readonly string[], rows: readonly unknown[][], conflict: string): Statement[] {
  const perStatement = Math.floor(D1_MAX_BOUND_PARAMETERS / columns.length);
  const row = `(${columns.map(() => '?').join(', ')})`;
  const statements: Statement[] = [];
  for (let start = 0; start < rows.length; start += perStatement) {
    const chunk = rows.slice(start, start + perStatement);
    statements.push(db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${chunk.map(() => row).join(', ')} ${conflict}`).bind(...chunk.flat()));
  }
  return statements;
}

/** D1 runs a batch as one call and one transaction; the Node test double without `batch` runs the statements in order. */
type BatchDatabase = Database & { batch?(statements: Statement[]): Promise<unknown> };

export async function runBatch(db: BatchDatabase, statements: Statement[]): Promise<void> {
  if (db.batch) { await db.batch(statements); return; }
  for (const statement of statements) await statement.run();
}
