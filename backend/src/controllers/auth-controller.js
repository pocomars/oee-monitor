const authService = require("../services/auth-service");
const { createSession, destroySession } = require("../middleware/authentication");

async function login(req, res, next) {
  try {
    const username = req.body && req.body.username;
    const password = req.body && req.body.password;
    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Username dan password wajib diisi." });
    }

    const user = await authService.authenticate(username, password);
    if (!user) return res.status(401).json({ error: "Username atau password salah." });
    createSession(user, res);
    return res.json({ user: user });
  } catch (error) {
    return next(error);
  }
}

function logout(req, res) {
  destroySession(req, res);
  res.json({ ok: true });
}

function currentUser(req, res) {
  res.json({ user: req.user });
}

module.exports = { currentUser, login, logout };
