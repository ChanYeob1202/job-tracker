import { describe, test, expect } from "vitest";   // 채점 선생님(Vitest)의 도구 3개 가져오기
import request from "supertest";
import { app } from "../app.js";

/* 
① 들여보내야 할 사람을 들여보내는가? (Happy path)
② 막아야 할 사람을 막는가? ⭐ 이쪽이 더 중요해요

test case
1. no token -> 401 
2. fake/borken -> 401
3. expired token -> 401 

describe -> folder (a label for a group)
test -> one test (the actual check)
vitest -> the teacher who opens every folder and grades every test

*/

// test 1 no cookie
describe("returns 401 when there is no cookie", async() => {
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
});