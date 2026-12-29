const test = require("node:test");
const assert = require("node:assert/strict");
const { createPasswordRecord, verifyPassword } = require("../src/services/password-utils");
const { AuthInputError, normalizeUsername, validateAccount } = require("../src/validators/auth-validator");

test("normalizes usernames and validates operator credentials", function () {
  assert.equal(normalizeUsername(" Operator.A "), "operator.a");
  assert.equal(validateAccount("Operator.A", "long-password-123"), "operator.a");
});

test("rejects weak or malformed operator credentials", function () {
  assert.throws(function () {
    validateAccount("op", "long-password-123");
  }, AuthInputError);
  assert.throws(function () {
    validateAccount("operator", "short");
  }, AuthInputError);
});

test("stores salted password hashes and verifies the password", async function () {
  const first = await createPasswordRecord("long-password-123");
  const second = await createPasswordRecord("long-password-123");
  assert.notDeepEqual(first.salt, second.salt);
  assert.notDeepEqual(first.hash, second.hash);
  assert.equal(await verifyPassword("long-password-123", first.salt, first.hash), true);
  assert.equal(await verifyPassword("wrong-password", first.salt, first.hash), false);
});
