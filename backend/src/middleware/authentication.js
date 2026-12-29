const crypto = require("crypto");

const COOKIE_NAME = "oee_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessions = new Map();

function sessionTokenFromRequest(req) {
  const cookieHeader = req.headers.cookie || "";
  const cookie = cookieHeader.split(";").map(function (part) {
    return part.trim();
  }).find(function (part) {
    return part.indexOf(COOKIE_NAME + "=") === 0;
  });
  return cookie ? cookie.slice(COOKIE_NAME.length + 1) : "";
}

function getSessionUser(req) {
  const token = sessionTokenFromRequest(req);
  const session = token && sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session.user;
}

function setCookie(res, value, maxAge) {
  const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
  res.setHeader("Set-Cookie",
    COOKIE_NAME + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge + secure);
}

function createSession(user, res) {
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(token, { user: user, expiresAt: Date.now() + SESSION_TTL_MS });
  setCookie(res, token, SESSION_TTL_MS / 1000);
}

function destroySession(req, res) {
  const token = sessionTokenFromRequest(req);
  if (token) sessions.delete(token);
  setCookie(res, "", 0);
}

function revokeSessionsForUser(userId) {
  sessions.forEach(function (session, token) {
    if (session.user.id === Number(userId)) sessions.delete(token);
  });
}

function requireAuthentication(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: "Silakan login untuk melanjutkan." });
  req.user = user;
  return next();
}

function requireRole(role) {
  return function (req, res, next) {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: "Akses hanya untuk admin." });
    }
    return next();
  };
}

module.exports = {
  createSession,
  destroySession,
  getSessionUser,
  requireAuthentication,
  requireRole,
  revokeSessionsForUser
};
