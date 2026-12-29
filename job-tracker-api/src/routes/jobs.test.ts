import "dotenv/config"
import { describe, test, expect } from "vitest"; 
import jwt from "jsonwebtoken";
import request from "supertest";
import { app } from "../app.js"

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

