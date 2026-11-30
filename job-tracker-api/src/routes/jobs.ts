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
  const postId = req.params.id;

  if (!postId) {
    return res.status(404).json({ error: "job not found" });
  }

  const result = await pool.query(
    `
        SELECT * FROM "Jobs" WHERE id = $1;
        `,
    [postId],
  );

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "job not found" });
  }

  const row = result.rows[0];

  return res.status(200).json(row);
});

jobRouter.patch(`/:id`, requireAuth, async (req, res) => {
  /* 
        table cell & edit form sends the request to this end point, so it should be able to handle multiple changed req.bodies
*/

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
  // [comapny = $1, status = $2]

  const values = [...Object.values(updates), postId, userId];
  // [Oddball, applied, 7deaefefqef, 7deafefeqef];

//   WHERE id = $${keys.length + 1} => It points to a position in the values array
  const query = (`
        UPDATE "Jobs"
        SET ${setClause}
        WHERE id = $${keys.length + 1} AND user_id = $${keys.length + 2}
        RETURNING *
        `);

    const result = await pool.query(query, values);
    console.log("SQL: ", query);
    console.log("VALUES: ", values)

    if(result.rowCount === 0){
        return res.status(404).json({ error: "Failed to update"});
    }

    return res.status(200).json( { row: result.rows[0]} );
});



jobRouter.delete("/delete/:id", requireAuth, async (req, res) => {
    const rowId = req.params.id;
    const userId = req?.user?.sub;


  if (!rowId) {
    return res.status(404).json({ error: "job not found" });
  }

  const result = await pool.query(`
    DELETE from "Jobs"
    WHERE id = $1 AND user_id = $2
    RETURNING *;
    `, [rowId, userId]);

  if (result.rowCount === 0) {
    return res.status(404).json({ error: "job not found" });
  }

  return res.status(200).json({ row: result.rows[0] });
});
