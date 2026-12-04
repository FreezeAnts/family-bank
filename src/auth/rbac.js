import { getDb } from '../db/pool.js';

export function getUserById(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function getUserByEmail(email) {
  return getDb()
    .prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE')
    .get(String(email).toLowerCase());
}

function unauthorized(message = 'Unauthorized') {
  const err = new Error(message);
  err.statusCode = 401;
  return err;
}

function forbidden(message = 'Forbidden') {
  const err = new Error(message);
  err.statusCode = 403;
  return err;
}

/** Real signed-in account (never the preview target). */
export function requireSessionUser(request) {
  const userId = request.session?.userId;
  if (!userId) throw unauthorized();
  const user = getUserById(userId);
  if (!user || user.status !== 'active') throw unauthorized();
  return user;
}

export function clearPreview(request) {
  if (request.session) delete request.session.previewChildId;
}

export function getPreviewChild(request) {
  const previewId = request.session?.previewChildId;
  if (!previewId) return null;
  const sessionUser = requireSessionUser(request);
  if (sessionUser.role !== 'parent') {
    clearPreview(request);
    return null;
  }
  const child = getUserById(previewId);
  if (!child || child.role !== 'child' || child.status !== 'active') {
    clearPreview(request);
    return null;
  }
  return child;
}

/**
 * Effective portal user: preview child when a parent is previewing, otherwise the session user.
 * Use for child-facing reads/writes and `/api/me` role routing.
 */
export function requireUser(request) {
  const sessionUser = requireSessionUser(request);
  const previewChild = getPreviewChild(request);
  if (previewChild) return previewChild;
  return sessionUser;
}

export function requireParent(request) {
  const user = requireSessionUser(request);
  if (user.role !== 'parent') throw forbidden();
  return user;
}

export function requireChild(request) {
  const user = requireUser(request);
  if (user.role !== 'child') throw forbidden();
  return user;
}

export function isPreviewing(request) {
  return Boolean(getPreviewChild(request));
}

export function clientIp(request) {
  return request.headers['cf-connecting-ip'] || request.ip;
}
