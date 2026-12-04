import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-bank-users-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.PARENT_EMAIL = 'parent@example.com';
process.env.CHILD_EMAIL = 'child@example.com';
process.env.DEV_AUTH_ENABLED = 'false';

const { migrate } = await import('../src/db/migrate.js');
const { seed } = await import('../src/db/seed.js');
const { getDb } = await import('../src/db/pool.js');
const { updateUserDisplayName } = await import('../src/services/users.js');

migrate();
seed();

const db = getDb();
const parent = db.prepare(`SELECT * FROM users WHERE role='parent'`).get();
const child = db.prepare(`SELECT * FROM users WHERE role='child'`).get();

test('parent can rename a family member', () => {
  const updated = updateUserDisplayName({
    userId: child.id,
    displayName: 'Josiah',
    actorUserId: parent.id,
    ip: '127.0.0.1',
  });
  assert.equal(updated.display_name, 'Josiah');
});

test('empty display name is rejected', () => {
  assert.throws(
    () =>
      updateUserDisplayName({
        userId: child.id,
        displayName: '   ',
        actorUserId: parent.id,
      }),
    /Display name required/
  );
});