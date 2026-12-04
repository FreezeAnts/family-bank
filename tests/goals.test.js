import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-bank-goals-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'test.sqlite');
process.env.SESSION_SECRET = 'test-session-secret-at-least-32-chars!!';
process.env.NODE_ENV = 'test';
process.env.PARENT_EMAIL = 'parent@example.com';
process.env.CHILD_EMAIL = 'child@example.com';
process.env.DEV_AUTH_ENABLED = 'false';

const { migrate } = await import('../src/db/migrate.js');
const { seed } = await import('../src/db/seed.js');
const { getDb } = await import('../src/db/pool.js');
const { postTransaction } = await import('../src/services/ledger.js');
const { createGoal, cancelGoal, listGoals, allocateToGoal } = await import('../src/services/goals.js');
const { listAccountsForUser } = await import('../src/services/accounts.js');

migrate();
seed();

const db = getDb();
const parent = db.prepare(`SELECT * FROM users WHERE role='parent'`).get();
const child = db.prepare(`SELECT * FROM users WHERE role='child'`).get();
const savings = db.prepare(`SELECT * FROM accounts WHERE user_id=? AND name='Savings'`).get(child.id);

postTransaction({
  type: 'opening_balance',
  description: 'test',
  initiatedBy: parent.id,
  approvedBy: parent.id,
  idempotencyKey: 'goal-test-open',
  lines: [
    { accountId: savings.id, direction: 'debit', amountCents: 5000 },
    { systemAccount: 'equity_opening', direction: 'credit', amountCents: 5000 },
  ],
});

test('cancel goal removes it from active list and frees earmarks', () => {
  const goal = createGoal({ userId: child.id, name: 'Bike', targetCents: 10_000 });
  allocateToGoal({
    userId: child.id,
    goalId: goal.id,
    accountId: savings.id,
    amountCents: 2000,
  });

  let acct = listAccountsForUser(child.id).find((a) => a.id === savings.id);
  assert.equal(acct.earmarked_cents, 2000);
  assert.equal(acct.available_cents, 3000);

  cancelGoal({ goalId: goal.id, userId: child.id, actorUserId: parent.id });
  assert.equal(listGoals(child.id).length, 0);

  acct = listAccountsForUser(child.id).find((a) => a.id === savings.id);
  assert.equal(acct.earmarked_cents, 0);
  assert.equal(acct.available_cents, 5000);

  const row = db.prepare('SELECT status FROM savings_goals WHERE id = ?').get(goal.id);
  assert.equal(row.status, 'cancelled');
});