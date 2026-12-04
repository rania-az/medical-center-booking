import mysql from 'mysql2/promise';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  // Return DATE/DATETIME/TIME as plain strings so no time-zone shifting happens
  // between MySQL, Node and the browser — times are always clinic local time.
  dateStrings: true,
  charset: 'utf8mb4',
});

type Params = (string | number | boolean | null)[];
type Executor = Pick<PoolConnection, 'query'>;

/** Run a SELECT and get typed rows back. */
export async function query<T>(sql: string, params: Params = [], conn: Executor = pool): Promise<T[]> {
  const [rows] = await conn.query<RowDataPacket[]>(sql, params);
  return rows as T[];
}

export async function queryOne<T>(sql: string, params: Params = [], conn: Executor = pool): Promise<T | null> {
  const rows = await query<T>(sql, params, conn);
  return rows[0] ?? null;
}

/** Run an INSERT/UPDATE/DELETE. */
export async function execute(sql: string, params: Params = [], conn: Executor = pool): Promise<ResultSetHeader> {
  const [result] = await conn.query<ResultSetHeader>(sql, params);
  return result;
}

/** Run `fn` inside a transaction; commits on success, rolls back on error. */
export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
