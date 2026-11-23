import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";

export const jobRouter: Router = Router();

jobRouter.get("/", requireAuth,  async (req, res) => {
    const userId = req?.user?.sub;
    const result = await pool.query(`
        SELECT * FROM "Jobs" WHERE user_id = $1
        `, [userId]);

    if(result.rowCount === 0 ){
        return res.status(404).json( {error: "Jobs not found" });
    }

    const rows = result.rows

    return res.status(200).json({rows});
});


jobRouter.get("/:id", requireAuth, async (req,res) => {
    const postId = req.params.id;

    if(!postId){
        return res.status(404).json({ error: "job not found"});
    }

    const result = await pool.query(`
        SELECT * FROM "Jobs" WHERE id = $1;
        `, [postId]);

    if(result.rowCount === 0){
        return res.status(404).json({ error: "job not found"});
    }

    const row = result.rows[0]

    return res.status(200).json(row)
})