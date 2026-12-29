const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

async function passwordHash(password, salt) {
  return Buffer.from(await scrypt(password, salt, KEY_LENGTH));
}

async function createPasswordRecord(password) {
  const salt = crypto.randomBytes(16);
  return { salt: salt, hash: await passwordHash(password, salt) };
}

async function verifyPassword(password, salt, expectedHash) {
  const actualHash = await passwordHash(password, salt);
  return crypto.timingSafeEqual(actualHash, Buffer.from(expectedHash));
}

module.exports = { createPasswordRecord, verifyPassword };
