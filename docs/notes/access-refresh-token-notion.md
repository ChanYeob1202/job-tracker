# Notion handoff: Access & Refresh Tokens

**Instructions for Claude:** Save this to Notion **Dev Brain**:
- **Part A** → a new page under **Fundamental Concepts** (concepts only).
- **Part B** → a new entry under **Project Logs** (my misunderstandings while learning this).

Before writing, read the rules page "Claude Rules — How to Teach & Save Concepts" (https://app.notion.com/p/40657e5023cc81ac99f2e1e0a35a9060) and follow its format.
Context: JobTracker backend rebuild, task 6 (`POST /auth/refresh` + `POST /auth/logout`), 2026-11-13.

---

## Part A — Fundamental Concept: Access Token & Refresh Token

### 1. What they are
| | Access token | Refresh token |
|---|---|---|
| Job | proves "I'm user 42" on **every request** | gets a **new access token** when the old one expires |
| Lifetime | short (15 min) | long (7 days) |
| Sent to | every protected route (`/jobs`, `/auth/me`) | only `/auth/refresh` and `/auth/logout` |
| Lives in | browser (httpOnly cookie) | browser (httpOnly cookie) **+** a hash in the DB |

### 2. How a JWT (the access token) is verified
A JWT is 3 parts: `header.payload.signature`. The payload is readable, not secret.

- **At login (signing):** `scramble(header + payload, JWT_SECRET)` → the signature.
- **On every request (verifying):** do the same scramble again and compare it with the signature in the token. Then check `exp > now`.
- Only 3 inputs are used: **the token, the secret, the clock.** No database.
- Editing the payload (e.g. `sub: 42` → `43`) breaks the signature. Forging a new one needs `JWT_SECRET`.

### 3. The problem with the access token
- The payload is **sealed at login**. It can't learn about anything that happens later (logout, a leak, a deleted account).
- A stolen copy is the same untouched string, so its signature is still real and it **passes the check**.
- So **a JWT can't be cancelled.** It works until it expires.
- Fix: keep it **short-lived** (15 min), so a leak lasts at most 15 minutes.
- New problem: the user would have to log in every 15 minutes. **The refresh token solves this.**

### 4. Where the refresh token is kept, and why
- **Browser:** the token itself, in an httpOnly cookie, sent along automatically.
- **DB:** a **record** of it (its hash), saved at login.
- Why store it: it lives 7 days, so it must be **cancellable**. "Cancelled" happens *after* the token was made, so the server has to remember it somewhere that can change after the token was signed: the DB (the "4th input").

| Event | What happens in the DB |
|---|---|
| login | **save** a row (hash of the refresh token) |
| refresh | **check** that the row exists |
| logout | **delete** the row (the server finds it from the refresh cookie the browser sends) |

Analogy: a signature-only check is a **wristband** (the guard checks only that it looks real). A stored token is a **guest list** (the guard checks your name, and a name can be crossed off).

### 5. How the refresh token is verified (2 checks)
```
check 1 (signature): jwt.verify(token, REFRESH_TOKEN_SECRET)  → real and not expired?
check 2 (DB):        is hash(token) in refresh_tokens?        → still allowed (not logged out)?
both pass   → issue a new access token
either fails → 401 → user is logged out
```
Check 1 proves the server made the token. Check 2 proves it hasn't been cancelled.
The DB check runs **only at `/auth/refresh`**, not on every request, so normal routes stay fast.

### 6. Why store a hash, not the token itself
- If the DB leaks and holds raw tokens, an attacker can use them to mint access tokens for **every user**.
- A hash is one-way: token → hash is easy, hash → token is impossible. A leaked hash is useless.
- To verify, hash the incoming token and compare it with the stored hash (the same idea as `password_hash`).

### 7. Refresh token rotation (optional upgrade)
- **Basic:** one row per login, and the row stays the same on each refresh.
- **Rotation:** every refresh also issues a new refresh token and swaps the row (R1 → R2 → R3).
- Benefit: if an old token (R1) is ever used again, two people hold it, which means **theft is detected**. Delete all of the user's rows and force a new login.
- Cost: more writes, and two tabs refreshing at the same moment can log the user out.

### 8. "Both cookies can be stolen together"
- True: if malware or someone with access to the device takes the cookie jar, they get both tokens.
- httpOnly blocks XSS from *reading* the cookies; HTTPS (`secure`) blocks network sniffing. Malware on the device beats every token design.
- **Refresh tokens don't prevent theft. They make it cancellable** (delete the DB row) **and, with rotation, detectable.**
- Extra layer: set the refresh cookie's `path: "/auth"` so it's only sent to auth routes.

### One-line summary
> The access token is checked on every request, by signature only, so it's fast but can't be cancelled; that's why it's short-lived. The refresh token is checked by signature **and** against the DB, only when a new access token is needed, so logout can cancel it.

---

## Part B — Project Log: Misunderstandings (task 6, 2026-11-13)

**Question that started it:** "My access token is already in an httpOnly cookie. If I make it last 7 days, why do I need a refresh endpoint?"

| # | What I thought | What's actually true |
|---|---|---|
| 1 | A logout endpoint can "wipe" a leaked token on the server. | Logout only clears the cookie in **that** browser. The server keeps no list of the JWTs it issued, so a copy elsewhere keeps working. |
| 2 | Giving the user a new access token makes the old (leaked) one useless. | The old one keeps working until **its own** expiry. What protects you is the **short expiry**; refresh just makes short expiry bearable. |
| 3 | The payload could carry "this user logged out". | The payload is **sealed at login**. It can't know about later events, and editing it breaks the signature. |
| 4 | The refresh token is stored in the DB instead of the cookie. | It's in **both**: the token in the cookie (the ticket), a hash in the DB (the guest list). |
| 5 | Every refresh replaces the refresh token in the DB. | Only with **rotation** (optional). In the basic version the row stays the same; only a new **access** token is made. |
| 6 | **Still open:** if the access cookie can be stolen, the refresh cookie can be too, so what does a refresh token protect? | Partial answer so far: it doesn't prevent theft; it makes theft **cancellable** (and detectable with rotation). Still needs to fully click. |

**What helped:** walking through a timeline (login → refresh → logout → hacker tries the stolen copy) and watching the DB table change at each step.

**Decision for task 6 (pending):** basic stored refresh tokens (`refresh_tokens` table → migration 008): save at login, check at refresh, delete at logout. Rotation later.
