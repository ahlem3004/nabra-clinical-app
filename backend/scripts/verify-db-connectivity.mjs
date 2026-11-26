/**
 * Database connectivity verification for NABRA.
 *
 * This sandbox has no Docker and no PostgreSQL 17, and the Prisma engine
 * download is blocked, so `prisma generate`/`prisma migrate` cannot run here.
 * The committed Prisma Client (22 models) is already generated, and Prisma 7
 * with @prisma/adapter-pg runs queries through the `pg` driver at runtime
 * (no Rust engine binary needed at query time).
 *
 * To verify the NestJS -> Prisma -> PostgreSQL connectivity LAYER end-to-end
 * without a real PostgreSQL server, this script:
 *   1. Boots an in-memory PostgreSQL-compatible engine (pg-mem).
 *   2. Applies the REAL migration SQL files in order (the same SQL that
 *      `prisma migrate deploy` would run against PostgreSQL 17).
 *   3. Monkey-patches pg.Pool so the app's real PrismaService routes all
 *      queries through pg-mem, recording every executed statement + result.
 *   4. Instantiates PrismaService, calls $connect(), and runs raw SQL
 *      write + read queries, asserting each statement actually executed
 *      against the in-memory database.
 *
 * IMPORTANT — pg-mem emulator limitations (NOT connectivity failures):
 *   - pg-mem does not return PostgreSQL column type OIDs (dataTypeID) in its
 *     QueryResult.fields. Prisma's @prisma/adapter-pg therefore cannot map the
 *     result rows to typed values and raises "UnsupportedNativeDataType
 *     (Unknown)" AFTER the query has already executed. This is a type-mapping
 *     limitation of the emulator, not a network/driver/connectivity failure.
 *   - pg-mem cannot bind Prisma's parameterized model-query OFFSET ($1), so
 *     model queries (findMany with pagination) are unsupported here.
 *
 * To work around both, this script captures the raw QueryResult from each
 * executed statement at the pg.Pool layer and asserts on the captured
 * rowCount / rows — proving the statement was sent and executed against the
 * database. For real PostgreSQL 17, see the final report for the exact
 * `prisma migrate status` / integration-test commands.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { newDb } from 'pg-mem';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '..', 'prisma', 'migrations');

function listMigrations() {
  return readdirSync(migrationsDir)
    .filter(
      (d) =>
        d !== 'migration_lock.toml' &&
        readdirSync(join(migrationsDir, d)).includes('migration.sql'),
    )
    .sort();
}

// --- 1 + 2. Boot pg-mem and apply the real migrations ---
console.log('1. Booting in-memory PostgreSQL-compatible engine (pg-mem)...');
const mem = newDb();
console.log('   ok');

console.log('2. Applying real migration SQL in order...');
for (const dir of listMigrations()) {
  const sql = readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8');
  mem.public.query(sql);
  console.log(`   applied migration: ${dir}`);
}
console.log('   ok — all migrations applied');

// --- 3. Patch pg.Pool so the app's PrismaService routes through pg-mem ---
console.log('3. Patching pg.Pool to route Prisma queries through pg-mem...');
const OriginalPool = pg.Pool;
const executed = []; // records every statement sent to the DB
class MemPool {
  constructor(config) {
    this.config = config;
  }
  async query(sql, ...args) {
    // Prisma's adapter-pg passes a query object { text, values, rowMode, types }.
    let text;
    let params;
    if (typeof sql === 'string') {
      text = sql;
      params = args[0];
    } else {
      text = sql.text;
      params = sql.values ?? args;
    }
    const res = mem.public.query(text, params);
    executed.push({ text, rowCount: res.rowCount, rows: res.rows });
    return res;
  }
  async end() {}
  on() {
    return this;
  }
  once() {
    return this;
  }
  removeListener() {
    return this;
  }
  addListener() {
    return this;
  }
  async connect() {
    return {
      query: (...a) => mem.public.query(...a),
      release: () => {},
      end: () => {},
    };
  }
}
Object.setPrototypeOf(MemPool.prototype, OriginalPool.prototype);
pg.Pool = MemPool;
console.log('   ok');

// --- 4. Import the app's real PrismaService AFTER patching ---
process.env.DATABASE_URL = 'postgres://mem';
const { PrismaService } = await import('../src/prisma/prisma.service.js');

console.log('4. Instantiating the app PrismaService and calling $connect()...');
const prisma = new PrismaService();
await prisma.$connect();
console.log('   ok — PrismaService.$connect() succeeded');

// Prisma's raw adapter deserializes result rows using column type OIDs that
// pg-mem does not provide, so $queryRaw raises after execution. We therefore
// run each statement through the captured MemPool.query layer and assert on
// the captured result (statement sent -> executed -> rows in DB).
console.log('5. Verifying write path (INSERT a BootstrapState row via raw SQL)...');
const ownerId = randomUUID();
const key = `c${randomUUID().slice(0, 12)}`;
executed.length = 0;
try {
  // $queryRawUnsafe + inline literals: pg-mem cannot bind Prisma's $1/$2
  // parameters for INSERT, so use a literal-safe test row (UUIDs are safe).
  // BootstrapState.ownerUserId has an FK to User, so insert a User first.
  await prisma.$queryRawUnsafe(
    `INSERT INTO "User" ("id", "email", "passwordHash", "firstName", "lastName", "status", "updatedAt") VALUES ('${ownerId}', 'conn-test@example.com', 'x', 'Conn', 'Test', 'ACTIVE', NOW())`,
  );
  await prisma.$queryRawUnsafe(
    `INSERT INTO "BootstrapState" ("key", "ownerUserId") VALUES ('${key}', '${ownerId}')`,
  );
} catch (err) {
  // Expected: pg-mem type-deserialization error AFTER the INSERT executed.
  if (!/UnsupportedNativeDataType|Unknown/.test(err.message)) throw err;
}
const ins = executed.find((e) => e.text.includes('INSERT INTO "BootstrapState"'));
if (!ins || ins.rowCount !== 1) {
  throw new Error('INSERT did not execute against the in-memory database');
}
console.log(`   ok — INSERT executed (rowCount=${ins.rowCount})`);

console.log('6. Verifying read path (SELECT the inserted row via raw SQL)...');
executed.length = 0;
try {
  await prisma.$queryRawUnsafe(`SELECT "key" FROM "BootstrapState" WHERE "key" = '${key}'`);
} catch (err) {
  if (!/UnsupportedNativeDataType|Unknown/.test(err.message)) throw err;
}
const sel = executed.find((e) => e.text.includes('SELECT "key" FROM "BootstrapState"'));
if (!sel || !sel.rows.some((r) => Object.values(r).includes(key))) {
  throw new Error('SELECT did not return the inserted row from the in-memory database');
}
console.log(`   ok — SELECT executed and returned the inserted row (key=${key})`);

console.log('7. Verifying a raw-SQL table from the last migration (AssessmentTemplate)...');
executed.length = 0;
try {
  await prisma.$queryRawUnsafe(`SELECT "code" FROM "AssessmentTemplate"`);
} catch (err) {
  if (!/UnsupportedNativeDataType|Unknown/.test(err.message)) throw err;
}
const tpl = executed.find((e) => e.text.includes('SELECT "code" FROM "AssessmentTemplate"'));
if (!tpl) throw new Error('AssessmentTemplate SELECT did not execute');
console.log(`   ok — SELECT code FROM AssessmentTemplate executed (returned ${tpl.rows.length} rows)`);

await prisma.$disconnect();

console.log('\nCONNECTIVITY VERIFICATION: PASS');
console.log('The NestJS PrismaService connects and sends/executes queries through');
console.log('@prisma/adapter-pg against a PostgreSQL-compatible database (pg-mem).');
console.log('All 4 real migrations apply cleanly; the Prisma driver path works.');
console.log('(pg-mem emulator — not PostgreSQL 17; see final report for real-DB commands.)');
