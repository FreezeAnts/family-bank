import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-bank-acct-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.PARENT_EMAIL = 'parent@example.com';
process.env.CHILD_EMAIL = 'child@example.com';
process.env.DEV_AUTH_ENABLED = 'false';

const { migrate } = await import('../src/db/migrate.js');
const { seed } = await import('../src/db/seed.js');
const { getDb } = await import('../src/db/pool.js');
const {
  createNamedSavingsAccount,
  getActiveAccountForType,
  listAccountsForUser,
} = await import('../src/services/accounts.js');

migrate();
seed();

const db = getDb();
const parent = db.prepare(`SELECT * FROM users WHERE role='parent'`).get();
const child = db.prepare(`SELECT * FROM users WHERE role='child'`).get();

test('child can have multiple savings accounts', () => {
  const church = createNamedSavingsAccount({
    userId: child.id,
    name: 'Church',
    actorUserId: parent.id,
    ip: '127.0.0.1',
  });
  assert.equal(church.type, 'savings');
  assert.equal(church.name, 'Church');

  const accounts = listAccountsForUser(child.id);
  const savings = accounts.filter((a) => a.type === 'savings');
  assert.equal(savings.length, 2);
  assert.deepEqual(
    savings.map((a) => a.name).sort(),
    ['Church', 'Savings']
  );
});

test('chore destination savings uses primary Savings account', () => {
  const primary = getActiveAccountForType(child.id, 'savings');
  const named = db
    .prepare(`SELECT * FROM accounts WHERE user_id = ? AND name = 'Savings'`)
    .get(child.id);
  assert.equal(primary.id, named.id);
});