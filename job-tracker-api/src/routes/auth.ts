import { Router } from "express";
import * as z from "zod";
import jwt from "jsonwebtoken";
import crpyto from "crypto";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter: Router = Router();

const JWT_SECRET = process.env.JWT_SECRET;
const REFRESH_SECRET = process.env.REFRESH_TOKEN_SECRET;

// ── Zod schemas ─────────────────────────────────────────────
// Defined once, outside the route, so it isn't rebuilt on every request.
const signUpZodSchema = z.object({
  // each value is a rule that describes what the filed must look like
  email: z.email({ message: "Invalid email address" }),
  password: z.string().min(8, { message: "Password should be longer than 8" }),
  userName: z.string().trim().min(1).max(10),
  jobTitle: z.string().trim().min(1).max(20),
});

const signInZodSchema = z.object({
  email: z.email({ message: "Invalid email address" }),
  password: z.string().min(8, { message: "Password should be longer than 8" }),
});

const hashToken = (token: string) => {
  return crpyto.createHash(`sha256`).update(token).digest("hex");
};

// ── Public routes ───────────────────────────────────────────
// Order follows the user's lifecycle: register → login → refresh → logout

authRouter.post("/register", async (req, res) => {
  const parsed = signUpZodSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message });
  }

  const { email, password, jobTitle, userName } = parsed.data;
  if (!email || !password || !jobTitle || !userName) {
    return res.status(400).json({ error: "missing fields" });
  }

  const saltRounds = 12;

  try {
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    await pool.query(
      `INSERT INTO users (email, password_hash, job_title, username) VALUES ($1, $2, $3, $4) RETURNING id`,
      [email, hashedPassword, jobTitle, userName],
    );
    return res.status(201).json({ message: "Registration successful" });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error) {
      if (error.code === `23505`) {
        return res.status(409).json({
          error: "Email is already registered",
        });
      }
    }
    console.error("Sign up failed. Error: ", error);
    return res.status(500).json({
      error: "Something went wrong on our end. Please try again later",
    });
  }
});

authRouter.post("/login", async (req, res) => {
  const parsed = signInZodSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message });
  }
  // 3. From here on, use the checked values, not req.body.
  const { email, password } = parsed.data;

  try {
    const result = await pool.query(`SELECT * FROM users WHERE email = $1`, [
      email,
    ]);
    if (result.rows.length > 0) {
      // ensures result found
      const loggedInUser = result.rows[0];
      const validUser = await bcrypt.compare(
        password,
        loggedInUser.password_hash,
      );

      if (validUser) {
        if (!JWT_SECRET || !REFRESH_SECRET) {
          console.error("JWT_SECRET is not set");
          return res.status(500).json({
            error: "Something went wrong on our end. Please try again ",
          });
        }

        const payload = {
          sub: loggedInUser.id,
          userName: loggedInUser.username,
          email: loggedInUser.email,
          jobTitle: loggedInUser.job_title,
        };

        const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: "1d" });
        const refreshToken = jwt.sign(payload, REFRESH_SECRET, {
          expiresIn: "7d",
        });

        const hashedToken = hashToken(refreshToken);
        const result = await pool.query(
          `UPDATE users
              SET refresh_token_hash = $1
              WHERE id = $2`,
          [hashedToken, payload.sub],
        );

        if (result.rowCount === 0) {
          // TODO: reject log in -> access token prob saved so clear token
          return res
            .status(500)
            .json({ error: "there was an error singing in" });
        }

        const { sub, email, userName, jobTitle } = payload;
        res.cookie("accessToken", accessToken, {
          httpOnly: true,
          sameSite: "none",
          maxAge: 24 * 60 * 60 * 1000,
          secure: true,
        });

        res.cookie("refreshToken", refreshToken, {
          httpOnly: true,
          sameSite: "none",
          maxAge: 7 * 24 * 60 * 60 * 1000,
          secure: true,
        });

        return res.json({ user: { sub, email, userName, jobTitle } });
      } else {
        return res
          .status(401)
          .json({ error: `Incorrect Email or Password. Try again` });
      }
    } else {
      return res
        .status(401)
        .json({ error: `Incorrect Email or Password. Try again` });
    }
  } catch (error) {
    console.error("Log in failed:", error);
    return res.status(500).json({
      error: "Something went wrong on our end. Please try again later",
    });
  }
});

authRouter.post("/refresh", async (req, res) => {
  const refreshToken = req.cookies.refreshToken;

  if (!refreshToken) {
    return res.status(404).json({ error: "Token Not Found" });
  }

  try {
    const refreshSecret = process.env.REFRESH_TOKEN_SECRET;
    // Verify refreshToken signature & database hash, then issue a new accessToken cookie

    if (refreshSecret && typeof refreshSecret === "string") {
      const payload = jwt.verify(refreshToken, refreshSecret);
      if (payload && typeof payload === "object") {
        const { sub, email, userName, jobTitle } = payload;
        // Matching refresh token with hashed refreshtoken with foreign key.
        const result = await pool.query(
          `SELECT id FROM users WHERE id = $1 AND refresh_token_hash = $2`,
          [sub, hashToken(refreshToken)],
        );

        const newPayload = { sub, email, userName, jobTitle };

        if (result.rows.length > 0) {
          if (JWT_SECRET && REFRESH_SECRET) {
            const newAccessToken = jwt.sign(newPayload, JWT_SECRET, {
              expiresIn: "1d",
            });
            const newRefreshToken = jwt.sign(newPayload, REFRESH_SECRET, {
              expiresIn: "7d",
            });

            const result = await pool.query(
              `UPDATE users SET refresh_token_hash = $1 WHERE id = $2`,
              [hashToken(newRefreshToken), sub],
            );

            if (result.rowCount === 0) {
              return res
                .status(500)
                .json({ error: "couldn't overwrite refresh token" });
            }

            res.cookie("accessToken", newAccessToken, {
              httpOnly: true,
              sameSite: "none",
              maxAge: 15 * 60 * 1000,
              secure: true,
            });

            res.cookie("refreshToken", newRefreshToken, {
              httpOnly: true,
              sameSite: "none",
              maxAge: 7 * 24 * 60 * 60 * 1000,
              secure: true,
            });
            return res.json({ user: { sub, email, userName, jobTitle } });
          }
        } else {
          return res
            .status(404)
            .json({ error: "User matching with refreshtoken not found" });
        }
      }
    } else {
      // when user not found
      return res.status(404).json({ error: "User not found" });
    }
  } catch (error) {
    return res
      .status(500)
      .json({ error: "Server wasn't able to issue access token" });
  }
});

// TODO (task 6): POST /logout
authRouter.post("/logout", requireAuth, async (req, res) => {
  const refreshToken = req.cookies.refreshToken;

  const userId = req?.user?.userId;

  if (!refreshToken) {
    return res.status(404).json({ error: "An Unauthroized request" });
  }
  if (!userId) {
    return res.status(404).json({ error: "[/auth/logout]: userId not found" });
  }
  // removing a value from refresh_token_hash
  const result = await pool.query(
    `
      UPDATE users
      SET refresh_token_hash = null
      WHERE id = $1
      `,
    [userId],
  );

  if (result.rowCount === 0) {
    return res
      .status(500)
      .json({ error: "failed to set refreh_token_hash value as null" });
  }

  res.clearCookie("accessToken", {
    httpOnly: true,
    sameSite: "none",
    secure: true,
    path: "/",
  });

  res.clearCookie("refreshToken", {
    httpOnly: true,
    sameSite: "none",
    secure: true, 
    path: "/",
  });

  return res
    .status(200)
    .json({ message: "successfully removed refreh token from data base & token" });
});

// ── Signed-in routes (requireAuth) ──────────────────────────

authRouter.get("/me", requireAuth, async (req, res) => {
  const userId = req?.user?.userId;
  if (!userId) {
    return res.status(401).json({ error: "Invalid Authorization" });
  }

  try {
    const result = await pool.query(
      `SELECT id, email, username, job_title FROM users WHERE id = $1`,
      [userId],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Couldn't find a user" });
    }

    const row = result.rows[0];
    const { id: sub, email, username: userName, job_title: jobTitle } = row;
    return res.status(200).json({ user: { sub, email, userName, jobTitle } });
  } catch (error: unknown) {
    console.error("GET /me failed: ", error);
    return res
      .status(500)
      .json({ error: "Something happend on our end try agian later." });
  }
});
