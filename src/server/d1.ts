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

/** Most expired rows one request deletes from a table: enough to keep up with the rows a day adds, small enough to bound each request's reads and writes. */
export const MAX_PRUNED_ROWS = 20;

/** Deletes the oldest rows of `table` (keyed by `key`, starting with `day`) before day `oldest`, at most MAX_PRUNED_ROWS of them, by a range of the key. */
export function pruneStatement(db: Database, table: string, key: readonly string[], oldest: number): Statement {
  const columns = key.join(', ');
  return db.prepare(`DELETE FROM ${table} WHERE (${columns}) IN (SELECT ${columns} FROM ${table} WHERE day < ? ORDER BY ${columns} LIMIT ?)`).bind(oldest, MAX_PRUNED_ROWS);
}

/** D1 runs a batch as one call and one transaction; the Node test double without `batch` runs the statements in order. */
type BatchDatabase = Database & { batch?(statements: Statement[]): Promise<unknown> };

export async function runBatch(db: BatchDatabase, statements: Statement[]): Promise<void> {
  if (db.batch) { await db.batch(statements); return; }
  for (const statement of statements) await statement.run();
}
