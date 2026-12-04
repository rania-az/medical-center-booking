import mysql from 'mysql2/promise';
import { config } from '../config.js';

/**
 * Used by the Docker entrypoint on start-up.
 * Waits until MySQL accepts connections, then exits with
 *   0 → the database has no tables yet (schema + demo data must be created)
 *   1 → already initialised, nothing to do
 *   2 → MySQL never became reachable
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      const conn = await mysql.createConnection(config.db);
      const [rows] = await conn.query<mysql.RowDataPacket[]>("SHOW TABLES LIKE 'users'");
      await conn.end();
      process.exit(rows.length === 0 ? 0 : 1);
    } catch {
      console.log(`Waiting for MySQL… (${attempt}/30)`);
      await sleep(2000);
    }
  }
  console.error('MySQL is not reachable');
  process.exit(2);
}

main();
