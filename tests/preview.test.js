import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-bank-preview-'));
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
  requireUser,
  requireParent,
  requireChild,
  getPreviewChild,
  clearPreview,
} = await import('../src/auth/rbac.js');

migrate();
seed();

const db = getDb();
const parent = db.prepare(`SELECT * FROM users WHERE role='parent'`).get();
const child = db.prepare(`SELECT * FROM users WHERE role='child'`).get();

function fakeRequest({ userId, previewChildId = undefined } = {}) {
  return {
    session: {
      userId,
      previewChildId,
    },
  };
}

test('preview resolves effective child for requireUser/requireChild', () => {
  const req = fakeRequest({ userId: parent.id, previewChildId: child.id });
  assert.equal(getPreviewChild(req)?.id, child.id);
  assert.equal(requireUser(req).id, child.id);
  assert.equal(requireChild(req).id, child.id);
  assert.equal(requireParent(req).id, parent.id);
});

test('clearPreview restores parent as effective user', () => {
  const req = fakeRequest({ userId: parent.id, previewChildId: child.id });
  clearPreview(req);
  assert.equal(getPreviewChild(req), null);
  assert.equal(requireUser(req).id, parent.id);
  assert.throws(() => requireChild(req), /Forbidden/);
});

test('invalid preview child id is cleared', () => {
  const req = fakeRequest({ userId: parent.id, previewChildId: 'missing-child' });
  assert.equal(getPreviewChild(req), null);
  assert.equal(requireUser(req).id, parent.id);
});
