import pg from "pg";

// return NUMERIC columns as JS numbers instead of strings
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// return DATE columns as plain YYYY-MM-DD strings so timezones can't shift them
pg.types.setTypeParser(1082, (v) => v);

const connectionString = process.env.DATABASE_URL ?? "postgres://lift:lift@localhost:5432/lift";

export const pool = new pg.Pool({ connectionString, max: 10 });

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query<T>(text, params);
  return res.rows;
}

export async function one<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
