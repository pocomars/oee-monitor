class AuthInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuthInputError";
  }
}

class DuplicateUsernameError extends Error {
  constructor() {
    super("Username sudah digunakan.");
    this.name = "DuplicateUsernameError";
  }
}

function normalizeUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function validateAccount(usernameValue, password) {
  const username = normalizeUsername(usernameValue);
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw new AuthInputError("Username harus 3–40 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.");
  }
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    throw new AuthInputError("Password harus 10–128 karakter.");
  }
  return username;
}

module.exports = {
  AuthInputError,
  DuplicateUsernameError,
  normalizeUsername,
  validateAccount
};
