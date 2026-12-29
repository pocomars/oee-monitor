const {
  validateDowntimeEvent,
  validateDowntimeEventFilters
} = require("../validators/downtime-event-validator");
const { LiveProductionValidationError } = require("../validators/live-production-validator");

const PAGE_SIZE = 50;

function mapDowntimeEvent(row) {
  return {
    id: String(row.id),
    date: String(row.production_date).slice(0, 10),
    machine: row.machine_name,
    line: row.line_name,
    shift: row.shift_name,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationMinutes: Number(row.duration_minutes),
    reason: row.reason,
    operator: row.operator_name,
    createdAt: row.created_at
  };
}

function createDowntimeEventsService(databasePool) {
  return {
    async listDowntimeEvents(filters) {
      const validated = validateDowntimeEventFilters(filters);
      const conditions = [];
      const values = [];
      if (validated.date) {
        values.push(validated.date);
        conditions.push("e.production_date = $" + values.length);
      }
      if (validated.machine) {
        values.push(validated.machine);
        conditions.push("m.name = $" + values.length);
      }
      const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
      const countResult = await databasePool.query(
        `SELECT COUNT(*)::int AS total
           FROM downtime_events e
           JOIN machines m ON m.id = e.machine_id
          ${where}`,
        values
      );
      const total = countResult.rows[0].total;
      const summaryResult = await databasePool.query(
        `SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (e.ended_at - e.started_at)) / 60), 0)
                  AS duration_minutes
           FROM downtime_events e
           JOIN machines m ON m.id = e.machine_id
          ${where}`,
        values
      );
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const page = Math.min(validated.page, totalPages);
      const pageValues = values.concat([PAGE_SIZE, (page - 1) * PAGE_SIZE]);
      const result = await databasePool.query(
        `SELECT e.id, e.production_date::text AS production_date, m.name AS machine_name,
                e.line_name, e.shift_name, e.started_at, e.ended_at,
                EXTRACT(EPOCH FROM (e.ended_at - e.started_at)) / 60 AS duration_minutes,
                e.reason, e.operator_name, e.created_at
           FROM downtime_events e
           JOIN machines m ON m.id = e.machine_id
          ${where}
          ORDER BY e.started_at DESC, e.id DESC
          LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
        pageValues
      );
      return {
        events: result.rows.map(mapDowntimeEvent),
        summary: { durationMinutes: Number(summaryResult.rows[0].duration_minutes) },
        pagination: { page, pageSize: PAGE_SIZE, total, totalPages }
      };
    },

    async createDowntimeEvent(input, actor) {
      const event = validateDowntimeEvent(input);
      const client = await databasePool.connect();
      let transactionStarted = false;
      try {
        await client.query("BEGIN");
        transactionStarted = true;
        const allowedCombination = await client.query(
          `SELECT 1
             FROM machine_line_part_combinations c
             JOIN master_machines mm ON mm.id = c.machine_id
             JOIN master_lines ml ON ml.id = c.line_id
             JOIN master_parts mp ON mp.id = c.part_id
            WHERE mm.name = $1 AND ml.name = $2
              AND c.is_active AND mm.is_active AND ml.is_active AND mp.is_active
            LIMIT 1
            FOR SHARE OF c, mm, ml, mp`,
          [event.machine, event.line]
        );
        if (!allowedCombination.rowCount) {
          throw new LiveProductionValidationError("Mesin dan line harus merupakan kombinasi master data yang aktif.");
        }

        const machineResult = await client.query(
          `INSERT INTO machines (name) VALUES ($1)
           ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [event.machine]
        );
        const result = await client.query(
          `INSERT INTO downtime_events (
             machine_id, production_date, line_name, shift_name, started_at, ended_at,
             reason, operator_user_id, operator_name
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id, production_date::text AS production_date, line_name, shift_name,
                     started_at, ended_at,
                     EXTRACT(EPOCH FROM (ended_at - started_at)) / 60 AS duration_minutes,
                     reason, operator_name, created_at`,
          [
            machineResult.rows[0].id,
            event.date,
            event.line,
            event.shift,
            event.startedAt,
            event.endedAt,
            event.reason,
            actor.id,
            actor.username
          ]
        );
        await client.query("COMMIT");
        transactionStarted = false;
        return mapDowntimeEvent(Object.assign(result.rows[0], { machine_name: event.machine }));
      } catch (error) {
        if (transactionStarted) await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
  };
}

const lazyPool = {
  query: function (sql, values) {
    return require("../config/database").query(sql, values);
  },
  connect: function () {
    return require("../config/database").connect();
  }
};
const defaultService = createDowntimeEventsService(lazyPool);

module.exports = Object.assign({ createDowntimeEventsService }, defaultService);
