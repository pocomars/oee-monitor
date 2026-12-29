const pool = require("../config/database");
const { createPasswordRecord, verifyPassword } = require("./password-utils");
const {
  AuthInputError,
  DuplicateUsernameError,
  normalizeUsername,
  validateAccount
} = require("../validators/auth-validator");
const DUMMY_CREDENTIALS = createPasswordRecord("invalid-password-placeholder");

function publicUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role
  };
}

async function ensureBootstrapAdmin() {
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
    throw new Error("ADMIN_USERNAME dan ADMIN_PASSWORD harus diatur di .env.");
  }
  const username = validateAccount(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD);
  const credentials = await createPasswordRecord(process.env.ADMIN_PASSWORD);
  await pool.query(
    `INSERT INTO app_users (username, password_salt, password_hash, role, is_active)
     VALUES ($1, $2, $3, 'admin', true)
     ON CONFLICT (username)
     DO UPDATE SET password_salt = EXCLUDED.password_salt,
                   password_hash = EXCLUDED.password_hash,
                   role = 'admin',
                   is_active = true`,
    [username, credentials.salt, credentials.hash]
  );
}

async function authenticate(usernameValue, password) {
  const username = normalizeUsername(usernameValue);
  if (!username || typeof password !== "string" || password.length > 128) return null;

  const result = await pool.query(
    `SELECT id, username, password_salt, password_hash, role, is_active
       FROM app_users
      WHERE username = $1`,
    [username]
  );
  const row = result.rows[0];
  const dummyCredentials = await DUMMY_CREDENTIALS;
  const salt = row ? row.password_salt : dummyCredentials.salt;
  const expectedHash = row ? row.password_hash : dummyCredentials.hash;
  const passwordMatches = await verifyPassword(password, salt, expectedHash);

  if (!row || !row.is_active || !passwordMatches) return null;
  return publicUser(row);
}

async function createOperator(usernameValue, password) {
  const username = validateAccount(usernameValue, password);
  const credentials = await createPasswordRecord(password);
  try {
    const result = await pool.query(
      `INSERT INTO app_users (username, password_salt, password_hash, role)
       VALUES ($1, $2, $3, 'operator')
       RETURNING id, username, role, is_active, created_at`,
      [username, credentials.salt, credentials.hash]
    );
    return result.rows[0];
  } catch (error) {
    if (error.code === "23505") throw new DuplicateUsernameError();
    throw error;
  }
}

async function listOperators() {
  const result = await pool.query(
    `SELECT id, username, is_active, created_at
       FROM app_users
      WHERE role = 'operator'
      ORDER BY username`
  );
  return result.rows;
}

async function setOperatorActive(id, isActive) {
  const result = await pool.query(
    `UPDATE app_users
        SET is_active = $2
      WHERE id = $1 AND role = 'operator'
      RETURNING id, username, is_active`,
    [id, isActive]
  );
  return result.rows[0] || null;
}

module.exports = {
  AuthInputError,
  DuplicateUsernameError,
  authenticate,
  createOperator,
  ensureBootstrapAdmin,
  listOperators,
  setOperatorActive
};
