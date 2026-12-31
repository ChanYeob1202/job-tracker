import "dotenv/config"
import { describe, test, expect, beforeAll, afterAll } from "vitest"; 
import jwt from "jsonwebtoken";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { app } from "../app.js"
import { pool } from "../db/pool.js"

let userId: string;
let token: string;

beforeAll(async() => {
    const result = await pool.query(
        `INSERT INTO users (email, password_hash, job_title, username) VALUES ($1, $2, $3, $4) RETURNING id`,
        [`test-${randomUUID()}@test.com`, "fake-hash", "Test", "testuser"]
    );
    userId = result.rows[0].id;
    token = jwt.sign({ sub: userId }, process.env.JWT_SECRET!)
    console.log("test userId: ", userId);
})

afterAll(async() => {
    // delete
    if(userId){
       await pool.query(
            `DELETE From users WHERE id = $1 RETURNING *` , [userId]
        )
    }
    await pool.end();
})

describe("PATCH /jobs/:id success case",()=> {
    let jobId:string;
    beforeAll(async() => {
        const res = await pool.query(
            `
            INSERT INTO "Jobs" ("company", "status", "source", "notes", "applied_at", "role", "website", "location", "salary","user_id") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id
            ` , [
                "openAI", "applied", "", "applied yesterday", "2026-12-02", "software engineer", "", "Los Angeles", "$50000/yr",`${userId}`
                ]
        )
        jobId = res.rows[0].id;
        console.log(jobId)
    });

    test("Returns 200 when successfully update the columns",
         async () => {
            const res = await request(app)
                .patch(`/jobs/${jobId}`)
                .set("Cookie", `accessToken=${token}`)
                .send({ status: "rejected", role: "software developer" });
            expect(res.status).toBe(200);
    });
    
    afterAll( async() => {
        // deleting jobs created in before all
        if(jobId){
            await pool.query(
                `
                DELETE FROM "Jobs" WHERE id = $1 AND user_id = $2
                `, [jobId, userId]
            )
        }
    })
})

describe("PATCH /jobs/:id", () => {
    test("Returns 400 when input is invalid", async () => {
        // make a log in cookie
        const token = jwt.sign( { sub: 1 }, process.env.JWT_SECRET!);
        const res = await request(app)
            .patch("/jobs/1")
            .set("Cookie", `accessToken=${token}`)
            .send({id: "07da5f08-16d6-4eef-bdfd-5e93439dd692"});
        expect(res.status).toBe(400);
    })

    test("Returns 400 when no editable fields are sent", async () => {
        const token = jwt.sign( { sub: 2}, process.env.JWT_SECRET!);
        const res = await request(app)
        .patch("/jobs/2")
        .set("Cookie", `accessToken=${token}`)
        .send({});
        expect(res.status).toBe(400);
    })
})

