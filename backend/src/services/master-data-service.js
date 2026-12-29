const pool = require("../config/database");
const { DuplicateMasterDataError, MasterDataValidationError } = require("../validators/master-data-validator");

const CATALOGS = Object.freeze({
  machines: { table: "master_machines" },
  lines: { table: "master_lines" },
  parts: { table: "master_parts" }
});

function catalogForType(type) {
  const catalog = CATALOGS[type];
  if (!catalog) throw new MasterDataValidationError("Jenis master data tidak valid.");
  return catalog;
}

async function listMasterData() {
  const results = await Promise.all([
    pool.query('SELECT id, name, is_active AS "isActive" FROM master_machines ORDER BY lower(name), id'),
    pool.query('SELECT id, name, is_active AS "isActive" FROM master_lines ORDER BY lower(name), id'),
    pool.query('SELECT id, name, is_active AS "isActive" FROM master_parts ORDER BY lower(name), id'),
    pool.query(
      `SELECT c.id, c.machine_id AS "machineId", c.line_id AS "lineId", c.part_id AS "partId",
              c.is_active AS "isActive", m.name AS machine, l.name AS line, p.name AS part,
              (m.is_active AND l.is_active AND p.is_active) AS "catalogsActive"
         FROM machine_line_part_combinations c
         JOIN master_machines m ON m.id = c.machine_id
         JOIN master_lines l ON l.id = c.line_id
         JOIN master_parts p ON p.id = c.part_id
        ORDER BY lower(m.name), lower(l.name), lower(p.name), c.id`
    )
  ]);
  return {
    machines: results[0].rows,
    lines: results[1].rows,
    parts: results[2].rows,
    combinations: results[3].rows
  };
}

async function listOperatorOptions() {
  const result = await pool.query(
    `SELECT m.name AS machine, l.name AS line, p.name AS part
       FROM machine_line_part_combinations c
       JOIN master_machines m ON m.id = c.machine_id
       JOIN master_lines l ON l.id = c.line_id
       JOIN master_parts p ON p.id = c.part_id
      WHERE c.is_active AND m.is_active AND l.is_active AND p.is_active
      ORDER BY lower(m.name), lower(l.name), lower(p.name)`
  );
  return result.rows;
}

async function getActiveCombinationForQr(id) {
  const result = await pool.query(
    `SELECT m.name AS machine, l.name AS line
       FROM machine_line_part_combinations c
       JOIN master_machines m ON m.id = c.machine_id
       JOIN master_lines l ON l.id = c.line_id
       JOIN master_parts p ON p.id = c.part_id
      WHERE c.id = $1 AND c.is_active AND m.is_active AND l.is_active AND p.is_active`,
    [id]
  );
  return result.rows[0] || null;
}

async function createCatalogItem(type, name) {
  const catalog = catalogForType(type);
  try {
    const result = await pool.query(
      `INSERT INTO ${catalog.table} (name) VALUES ($1)
       RETURNING id, name, is_active AS "isActive"`,
      [name]
    );
    return result.rows[0];
  } catch (error) {
    if (error.code === "23505") throw new DuplicateMasterDataError();
    throw error;
  }
}

async function setCatalogItemActive(type, id, isActive) {
  const catalog = catalogForType(type);
  const result = await pool.query(
    `UPDATE ${catalog.table} SET is_active = $2 WHERE id = $1
     RETURNING id, name, is_active AS "isActive"`,
    [id, isActive]
  );
  return result.rows[0] || null;
}

async function createCombination(input) {
  try {
    const result = await pool.query(
      `INSERT INTO machine_line_part_combinations (machine_id, line_id, part_id)
       SELECT m.id, l.id, p.id
         FROM master_machines m
         CROSS JOIN master_lines l
         CROSS JOIN master_parts p
        WHERE m.id = $1 AND l.id = $2 AND p.id = $3
          AND m.is_active AND l.is_active AND p.is_active
       RETURNING id, machine_id AS "machineId", line_id AS "lineId", part_id AS "partId",
                 is_active AS "isActive"`,
      [input.machineId, input.lineId, input.partId]
    );
    if (!result.rows[0]) {
      throw new MasterDataValidationError("Kombinasi harus menggunakan mesin, line, dan part yang aktif.");
    }
    return result.rows[0];
  } catch (error) {
    if (error.code === "23505") throw new DuplicateMasterDataError();
    throw error;
  }
}

async function setCombinationActive(id, isActive) {
  const result = await pool.query(
    `UPDATE machine_line_part_combinations
        SET is_active = $2
      WHERE id = $1
      RETURNING id, machine_id AS "machineId", line_id AS "lineId", part_id AS "partId",
                is_active AS "isActive"`,
    [id, isActive]
  );
  return result.rows[0] || null;
}

module.exports = {
  createCatalogItem,
  createCombination,
  getActiveCombinationForQr,
  listMasterData,
  listOperatorOptions,
  setCatalogItemActive,
  setCombinationActive
};
