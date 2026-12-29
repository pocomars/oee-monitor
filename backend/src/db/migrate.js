const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });

const pool = require("../config/database");

async function migrate() {
  const directory = path.resolve(__dirname, "../../../database/migrations");
  const files = fs.readdirSync(directory)
    .filter(function (file) { return /^\d+_.+\.sql$/.test(file); })
    .sort();
  const client = await pool.connect();

  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`
    );

    for (const file of files) {
      const applied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [file]
      );
      if (applied.rowCount) continue;

      const sql = fs.readFileSync(path.join(directory, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log("Migration diterapkan:", file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    if (!files.length) console.log("Tidak ada file migrasi untuk diterapkan.");
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch(function (error) {
  console.error("Migrasi database gagal:", error);
  process.exitCode = 1;
});
