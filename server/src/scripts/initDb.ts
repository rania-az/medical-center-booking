import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from '../config.js';

/** Creates (or re-creates) all tables from db/schema.sql */
async function main() {
  const sql = await readFile(new URL('../../db/schema.sql', import.meta.url), 'utf8');
  const conn = await mysql.createConnection({ ...config.db, multipleStatements: true });
  await conn.query(sql);
  await conn.end();
  console.log('✔ Database schema created');
}

main().catch((err) => {
  console.error('✖ Failed to create schema:', err.message);
  process.exit(1);
});
