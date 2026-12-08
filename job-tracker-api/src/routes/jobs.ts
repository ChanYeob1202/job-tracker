import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";

export const jobRouter: Router = Router();

jobRouter.get("/", requireAuth, async (req, res) => {
  const userId = req?.user?.sub;
  const result = await pool.query(
    `
        SELECT * FROM "Jobs" WHERE user_id = $1
        `,
    [userId],
  );

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "Jobs not found" });
  }
  const rows = result.rows;
  return res.status(200).json({ rows });
});

jobRouter.get("/:id", requireAuth, async (req, res) => {
  const userId = req?.user?.sub;
  const postId = req.params.id;

  if (!postId) {
    return res.status(404).json({ error: "job not found" });
  }

  const result = await pool.query(
    `
  SELECT * FROM "Jobs"
  WHERE id = $1 AND user_id = $2;
  `,
    [postId, userId],
  );
  if (result.rowCount === 0) {
    return res.status(404).json({ error: "job not found" });
  }

  const row = result.rows[0];
  return res.status(200).json(row);
});

// create a row
jobRouter.post("/", requireAuth, async (req, res) => {
  const userId = req?.user?.sub;
  const uploads = req.body;
  // TODO: check if status needed to be handled here ( default value = "applied") but what if front end sends other status
  const {
    company,
    role,
    source,
    applied_at,
    location,
    salary,
    website,
    notes,
  } = uploads;
  console.log("applied_at", JSON.stringify(applied_at));

  if (!uploads?.company?.trim() || !uploads?.role?.trim()) {
    return res.status(400).json({ error: "Company are required" });
  }
  // null = role, notes, salary, website, location

  try {
    const query = `
        INSERT INTO "Jobs" (
        company, role, source, applied_at, location, salary, website, notes, user_id
        ) 
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *;
      `;

    const values = [
      company,
      role,
      source ?? null,
      applied_at || null,
      location ?? null,
      salary ?? null,
      website ?? null,
      notes ?? null,
      userId,
    ];

    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
      res.status(400).json({ error: "Bad Request, wasn't able to store data" });
    }

    return res
      .status(200)
      .json({ message: "Created an application successfully" });
  } catch (error) {
    res.status(500).json({ error: error });
  }
});

jobRouter.patch(`/:id`, requireAuth, async (req, res) => {
  const postId = req.params.id;
  const userId = req?.user?.sub;
  const updates = req.body;

  const keys = Object.keys(updates);

  if (!postId) {
    return res.status(404).json({ error: "job not found" });
  }

  if (keys.length === 0) {
    return res.status(400).json({ error: "No Fields Found" });
  }

  const setClause = keys
    .map((key, index) => {
      return `${key} = $${index + 1}`;
    })
    .join(`, `);

  const values = [...Object.values(updates), postId, userId];
  const query = `
        UPDATE "Jobs"
        SET ${setClause}
        WHERE id = $${keys.length + 1} AND user_id = $${keys.length + 2}
        RETURNING *
        `;

  const result = await pool.query(query, values);
  console.log("SQL: ", query);
  console.log("VALUES: ", values);

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "Failed to update" });
  }

  return res.status(200).json({ row: result.rows[0] });
});

jobRouter.delete("/delete/:id", requireAuth, async (req, res) => {
  const rowId = req.params.id;
  const userId = req?.user?.sub;

  if (!rowId) {
    return res.status(404).json({ error: "job not found" });
  }

  const result = await pool.query(
    `
    DELETE from "Jobs"
    WHERE id = $1 AND user_id = $2
    RETURNING *;
    `,
    [rowId, userId],
  );

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "job not found" });
  }

  return res.status(200).json({ row: result.rows[0] });
});
