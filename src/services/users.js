import { getDb } from '../db/pool.js';
import { getUserById } from '../auth/rbac.js';
import { writeAudit } from './audit.js';
import { nowIso } from '../utils/ids.js';

const MAX_DISPLAY_NAME_LEN = 80;

export function updateUserDisplayName({ userId, displayName, actorUserId, ip }) {
  const trimmed = String(displayName || '').trim();
  if (!trimmed) throw new Error('Display name required');
  if (trimmed.length > MAX_DISPLAY_NAME_LEN) throw new Error('Display name is too long');

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('User not found');
  if (user.status !== 'active') throw new Error('Cannot rename a disabled user');
  if (user.display_name === trimmed) return user;

  const now = nowIso();
  db.prepare(`UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?`).run(trimmed, now, userId);

  writeAudit({
    actorUserId,
    action: 'user_rename',
    entityType: 'user',
    entityId: userId,
    before: { display_name: user.display_name },
    after: { display_name: trimmed },
    ip,
  });

  return getUserById(userId);
}