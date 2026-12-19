import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROOT, now, id, hashToken, encryptToken, decryptToken, publicUser,
  sql, one, withTransaction, initDb, closeDb, asBuffer, num, storageBackend
} from './db.js';
import { QUESTIONS, CATEGORIES } from './questions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'na_session';
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const ALLOWED_AUDIO = new Set([
  'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav',
  'audio/aac', 'audio/x-m4a', 'audio/mp3', 'video/webm', 'application/ogg'
]);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 }
});

function cookieOpts() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MS
  };
}

async function createSession(res, userId) {
  const sid = crypto.randomBytes(32).toString('hex');
  await sql('INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)', [sid, userId, now() + SESSION_MS]);
  res.cookie(SESSION_COOKIE, sid, cookieOpts());
}

async function clearSession(req, res) {
  const sid = req.cookies[SESSION_COOKIE];
  if (sid) await sql('DELETE FROM sessions WHERE id = $1', [sid]);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

async function loadUser(req) {
  const sid = req.cookies[SESSION_COOKIE];
  if (!sid) return null;
  const session = await one('SELECT * FROM sessions WHERE id = $1', [sid]);
  if (!session || num(session.expires_at) < now()) {
    if (session) await sql('DELETE FROM sessions WHERE id = $1', [sid]);
    return null;
  }
  return one('SELECT * FROM users WHERE id = $1', [session.user_id]);
}

async function requireAuth(req, res, next) {
  try {
    const user = await loadUser(req);
    if (!user) return res.status(401).json({ error: 'auth_required' });
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function parseOrigin(value) {
  if (!value || value === 'null') return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

function originOf(req, { allowReferer = true, allowCookie = true } = {}) {
  const configured = parseOrigin(process.env.APP_ORIGIN);
  if (configured) return configured;
  const fromOrigin = parseOrigin(req.get('origin'));
  if (fromOrigin) return fromOrigin;
  if (allowReferer) {
    const fromReferer = parseOrigin(req.get('referer'));
    if (fromReferer) return fromReferer;
  }
  if (allowCookie) {
    const fromCookie = parseOrigin(req.cookies?.na_public_origin);
    if (fromCookie) return fromCookie;
  }
  return `${req.protocol}://${req.get('host')}`;
}

function googleConfig() {
  const missing = [];
  if (!process.env.GOOGLE_CLIENT_ID) missing.push('GOOGLE_CLIENT_ID');
  if (!process.env.GOOGLE_CLIENT_SECRET) missing.push('GOOGLE_CLIENT_SECRET');
  return { configured: missing.length === 0, missing };
}

async function seedFamily(userId, locale) {
  const existing = await one('SELECT COUNT(*) AS n FROM family_members WHERE user_id = $1', [userId]);
  if (Number(existing.n)) return;
  const stamp = now();
  const mom = locale === 'en' ? 'Mom' : '엄마';
  const dad = locale === 'en' ? 'Dad' : '아빠';
  await sql('INSERT INTO family_members (id, user_id, name, relation, created_at) VALUES ($1, $2, $3, $4, $5)', [id(), userId, mom, 'mom', stamp]);
  await sql('INSERT INTO family_members (id, user_id, name, relation, created_at) VALUES ($1, $2, $3, $4, $5)', [id(), userId, dad, 'dad', stamp]);
}

function invitationLink(req, token) {
  return `${originOf(req)}/r/${token}`;
}

async function serializeInvitation(req, row) {
  const member = await one('SELECT * FROM family_members WHERE id = $1', [row.family_member_id]);
  const token = await decryptToken(row.token_enc);
  return {
    id: row.id,
    familyMemberId: row.family_member_id,
    recipientName: member?.name || '',
    relation: member?.relation || 'other',
    questionText: row.question_text,
    questionCategory: row.question_category,
    questionKey: row.question_key,
    status: row.status,
    createdAt: num(row.created_at),
    answeredAt: num(row.answered_at),
    lastSharedAt: num(row.last_shared_at),
    revokedAt: num(row.revoked_at),
    path: row.status === 'revoked' ? null : `/r/${token}`,
    link: row.status === 'revoked' ? null : invitationLink(req, token)
  };
}

async function serializeRecording(row) {
  const member = await one('SELECT * FROM family_members WHERE id = $1', [row.family_member_id]);
  return {
    id: row.id,
    invitationId: row.invitation_id,
    familyMemberId: row.family_member_id,
    recipientName: member?.name || '',
    relation: member?.relation || 'other',
    questionText: row.question_text,
    mimeType: row.mime_type,
    durationMs: Number(row.duration_ms),
    sizeBytes: Number(row.size_bytes),
    favorite: Boolean(Number(row.favorite)),
    createdAt: num(row.created_at)
  };
}

async function addNotification(userId, type, invitationId, recordingId, titles, bodies) {
  await sql(`
    INSERT INTO notifications (id, user_id, type, invitation_id, recording_id, title_ko, title_en, body_ko, body_en, read, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10)
  `, [id(), userId, type, invitationId, recordingId, titles.ko, titles.en, bodies.ko, bodies.en, now()]);
}

async function checkReminders(user) {
  if (!Number(user.reminder_enabled)) return;
  const cutoff = now() - Number(user.reminder_days) * 24 * 60 * 60 * 1000;
  const pending = await sql(`
    SELECT i.*, f.name AS recipient_name
    FROM invitations i
    JOIN family_members f ON f.id = i.family_member_id
    WHERE i.user_id = $1 AND i.status = 'pending' AND i.created_at <= $2
  `, [user.id, cutoff]);
  const dayAgo = now() - 24 * 60 * 60 * 1000;
  for (const inv of pending) {
    const recent = await one(`
      SELECT id FROM notifications
      WHERE user_id = $1 AND type = 'reminder' AND invitation_id = $2 AND created_at > $3
    `, [user.id, inv.id, dayAgo]);
    if (recent) continue;
    await addNotification(
      user.id,
      'reminder',
      inv.id,
      null,
      { ko: '아직 답을 기다리는 질문이 있어요', en: 'A question is still waiting for an answer' },
      {
        ko: `${inv.recipient_name}에게 보낸 질문이 아직 답변되지 않았어요.`,
        en: `Your question to ${inv.recipient_name} is still unanswered.`
      }
    );
  }
}

function mimeBase(type) {
  return String(type || '').split(';')[0].trim().toLowerCase();
}

function extForMime(mime) {
  const base = mimeBase(mime);
  if (base.includes('mp4') || base.includes('m4a') || base.includes('aac')) return 'm4a';
  if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
  if (base.includes('ogg')) return 'ogg';
  if (base.includes('wav')) return 'wav';
  return 'webm';
}

async function ownedRecording(userId, recordingId) {
  return one(
    'SELECT id, invitation_id, user_id, family_member_id, question_text, file_name, mime_type, duration_ms, size_bytes, favorite, created_at FROM recordings WHERE id = $1 AND user_id = $2',
    [recordingId, userId]
  );
}

async function loadAudioBytes(userId, recordingId) {
  return one('SELECT mime_type, audio_bytes, size_bytes FROM recordings WHERE id = $1 AND user_id = $2', [recordingId, userId]);
}

function sendAudio(req, res, recording, download) {
  const bytes = asBuffer(recording.audio_bytes);
  if (!bytes.length) return res.status(404).json({ error: 'audio_missing' });
  const mime = mimeBase(recording.mime_type) || 'audio/webm';
  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  if (download) {
    const filename = `never-asked-${recording.id || 'audio'}.${extForMime(mime)}`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (!match) return res.status(416).end();
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : bytes.length - 1;
    if (start >= bytes.length || end >= bytes.length || start > end) {
      res.setHeader('Content-Range', `bytes */${bytes.length}`);
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
    res.setHeader('Content-Length', end - start + 1);
    return res.end(bytes.subarray(start, end + 1));
  }
  res.setHeader('Content-Length', bytes.length);
  res.end(bytes);
}

async function deleteUserData(userId) {
  await sql('DELETE FROM users WHERE id = $1', [userId]);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, google: googleConfig(), storage: storageBackend() });
});

app.get('/api/auth/google/status', (_req, res) => {
  res.json(googleConfig());
});

app.post('/api/auth/register', async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  const name = String(req.body.name || '').trim();
  const locale = req.body.locale === 'en' ? 'en' : 'ko';
  if (!validEmail(email)) return res.status(400).json({ error: 'invalid_email' });
  if (password.length < 8) return res.status(400).json({ error: 'weak_password' });
  if (name.length < 1 || name.length > 80) return res.status(400).json({ error: 'invalid_name' });
  if (await one('SELECT id FROM users WHERE email = $1', [email])) {
    return res.status(409).json({ error: 'email_taken' });
  }
  const userId = id();
  await sql(`
    INSERT INTO users (id, email, password_hash, name, locale, theme, reminder_enabled, reminder_days, created_at)
    VALUES ($1, $2, $3, $4, $5, 'light', 1, 3, $6)
  `, [userId, email, bcrypt.hashSync(password, 10), name, locale, now()]);
  await seedFamily(userId, locale);
  await createSession(res, userId);
  const user = await one('SELECT * FROM users WHERE id = $1', [userId]);
  res.status(201).json({ user: publicUser(user) });
});

app.post('/api/auth/login', async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');
  const user = await one('SELECT * FROM users WHERE email = $1', [email]);
  if (!user || !user.password_hash || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'invalid_credentials' });
  }
  await createSession(res, user.id);
  res.json({ user: publicUser(user) });
});

app.post('/api/auth/logout', async (req, res) => {
  await clearSession(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  const user = await loadUser(req);
  if (!user) return res.status(401).json({ error: 'auth_required' });
  res.json({ user: publicUser(user) });
});

app.get('/auth/google', (req, res) => {
  const cfg = googleConfig();
  if (!cfg.configured) {
    return res.status(503).json({
      error: 'google_not_configured',
      missing: cfg.missing,
      message: `Google sign-in needs ${cfg.missing.join(' and ')}.`
    });
  }
  const state = crypto.randomBytes(16).toString('hex');
  const publicOrigin = originOf(req);
  res.cookie('na_oauth_state', state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000, path: '/' });
  res.cookie('na_public_origin', publicOrigin, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000, path: '/' });
  const redirectUri = `${publicOrigin}/auth/google/callback`;
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');
  res.redirect(url.toString());
});

app.get('/auth/google/callback', async (req, res) => {
  const cfg = googleConfig();
  if (!cfg.configured) {
    return res.status(503).send(`Google sign-in is not configured. Missing: ${cfg.missing.join(', ')}`);
  }
  const { code, state } = req.query;
  if (!code || !state || state !== req.cookies.na_oauth_state) {
    return res.redirect('/?authError=google_state');
  }
  res.clearCookie('na_oauth_state', { path: '/' });
  try {
    const redirectUri = `${originOf(req, { allowReferer: false })}/auth/google/callback`;
    res.clearCookie('na_public_origin', { path: '/' });
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      })
    });
    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      return res.redirect('/?authError=google_token');
    }
    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` }
    });
    const profile = await profileRes.json();
    if (!profileRes.ok || !profile.email || !profile.sub) {
      return res.redirect('/?authError=google_profile');
    }
    const email = normalizeEmail(profile.email);
    let user = await one('SELECT * FROM users WHERE google_id = $1', [profile.sub])
      || await one('SELECT * FROM users WHERE email = $1', [email]);
    if (!user) {
      const userId = id();
      const name = String(profile.name || email.split('@')[0]).slice(0, 80);
      await sql(`
        INSERT INTO users (id, email, password_hash, name, google_id, locale, theme, reminder_enabled, reminder_days, created_at)
        VALUES ($1, $2, NULL, $3, $4, 'ko', 'light', 1, 3, $5)
      `, [userId, email, name, profile.sub, now()]);
      await seedFamily(userId, 'ko');
      user = await one('SELECT * FROM users WHERE id = $1', [userId]);
    } else if (!user.google_id) {
      await sql('UPDATE users SET google_id = $1 WHERE id = $2', [profile.sub, user.id]);
      user = await one('SELECT * FROM users WHERE id = $1', [user.id]);
    }
    await createSession(res, user.id);
    res.redirect('/');
  } catch {
    res.redirect('/?authError=google_failed');
  }
});

app.patch('/api/me', requireAuth, async (req, res) => {
  const name = req.body.name != null ? String(req.body.name).trim() : req.user.name;
  const locale = req.body.locale === 'en' || req.body.locale === 'ko' ? req.body.locale : req.user.locale;
  const theme = req.body.theme === 'dark' || req.body.theme === 'light' ? req.body.theme : req.user.theme;
  const reminderEnabled = req.body.reminderEnabled == null ? Number(req.user.reminder_enabled) : (req.body.reminderEnabled ? 1 : 0);
  let reminderDays = req.body.reminderDays == null ? Number(req.user.reminder_days) : Number(req.body.reminderDays);
  if (!name || name.length > 80) return res.status(400).json({ error: 'invalid_name' });
  if (![1, 2, 3, 7, 14].includes(reminderDays)) reminderDays = Number(req.user.reminder_days);
  await sql(`
    UPDATE users SET name = $1, locale = $2, theme = $3, reminder_enabled = $4, reminder_days = $5 WHERE id = $6
  `, [name, locale, theme, reminderEnabled, reminderDays, req.user.id]);
  const user = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  res.json({ user: publicUser(user) });
});

app.delete('/api/account', requireAuth, async (req, res) => {
  await deleteUserData(req.user.id);
  await clearSession(req, res);
  res.json({ ok: true });
});

app.get('/api/family', requireAuth, async (req, res) => {
  const members = await sql('SELECT * FROM family_members WHERE user_id = $1 ORDER BY created_at', [req.user.id]);
  res.json({
    members: members.map((m) => ({ ...m, created_at: num(m.created_at) }))
  });
});

app.post('/api/family', requireAuth, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const relation = ['mom', 'dad', 'other'].includes(req.body.relation) ? req.body.relation : 'other';
  if (!name || name.length > 80) return res.status(400).json({ error: 'invalid_name' });
  const member = { id: id(), user_id: req.user.id, name, relation, created_at: now() };
  await sql('INSERT INTO family_members (id, user_id, name, relation, created_at) VALUES ($1, $2, $3, $4, $5)', [
    member.id, member.user_id, member.name, member.relation, member.created_at
  ]);
  res.status(201).json({ member });
});

app.patch('/api/family/:id', requireAuth, async (req, res) => {
  const member = await one('SELECT * FROM family_members WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!member) return res.status(404).json({ error: 'not_found' });
  const name = req.body.name != null ? String(req.body.name).trim() : member.name;
  const relation = ['mom', 'dad', 'other'].includes(req.body.relation) ? req.body.relation : member.relation;
  if (!name || name.length > 80) return res.status(400).json({ error: 'invalid_name' });
  await sql('UPDATE family_members SET name = $1, relation = $2 WHERE id = $3', [name, relation, member.id]);
  const updated = await one('SELECT * FROM family_members WHERE id = $1', [member.id]);
  res.json({ member: { ...updated, created_at: num(updated.created_at) } });
});

app.delete('/api/family/:id', requireAuth, async (req, res) => {
  const member = await one('SELECT * FROM family_members WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!member) return res.status(404).json({ error: 'not_found' });
  await sql('DELETE FROM family_members WHERE id = $1', [member.id]);
  res.json({ ok: true });
});

app.get('/api/questions', (req, res) => {
  const locale = req.query.locale === 'en' ? 'en' : 'ko';
  const category = req.query.category ? String(req.query.category) : '';
  const items = QUESTIONS
    .filter((q) => !category || q.category === category)
    .map((q) => ({ id: q.id, category: q.category, text: q[locale] }));
  const categories = CATEGORIES.map((c) => ({ id: c.id, name: c[locale] }));
  res.json({ questions: items, categories });
});

app.get('/api/questions/random', (req, res) => {
  const locale = req.query.locale === 'en' ? 'en' : 'ko';
  const category = req.query.category ? String(req.query.category) : '';
  const pool = QUESTIONS.filter((q) => !category || q.category === category);
  const q = pool[Math.floor(Math.random() * pool.length)];
  res.json({ question: { id: q.id, category: q.category, text: q[locale] } });
});

app.get('/api/favorites', requireAuth, async (req, res) => {
  const locale = req.user.locale === 'en' ? 'en' : 'ko';
  const rows = await sql('SELECT * FROM favorite_questions WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id]);
  const favorites = rows.map((row) => {
    const lib = QUESTIONS.find((q) => q.id === row.question_key);
    return {
      questionKey: row.question_key,
      text: row.custom_text || lib?.[locale] || row.question_key,
      category: row.category || lib?.category || 'custom',
      custom: Boolean(row.custom_text)
    };
  });
  res.json({ favorites });
});

app.post('/api/favorites', requireAuth, async (req, res) => {
  const customText = req.body.customText ? String(req.body.customText).trim() : '';
  let questionKey = String(req.body.questionKey || '').trim();
  let category = req.body.category ? String(req.body.category) : null;
  if (customText) {
    if (customText.length > 300) return res.status(400).json({ error: 'invalid_question' });
    questionKey = `custom:${crypto.createHash('sha256').update(customText).digest('hex').slice(0, 16)}`;
    category = 'custom';
  } else {
    const lib = QUESTIONS.find((q) => q.id === questionKey);
    if (!lib) return res.status(400).json({ error: 'invalid_question' });
    category = lib.category;
  }
  await sql(`
    INSERT INTO favorite_questions (user_id, question_key, custom_text, category, created_at)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (user_id, question_key) DO UPDATE SET custom_text = excluded.custom_text
  `, [req.user.id, questionKey, customText || null, category, now()]);
  res.status(201).json({ ok: true, questionKey });
});

app.delete('/api/favorites/:key', requireAuth, async (req, res) => {
  await sql('DELETE FROM favorite_questions WHERE user_id = $1 AND question_key = $2', [req.user.id, req.params.key]);
  res.json({ ok: true });
});

app.get('/api/invitations', requireAuth, async (req, res) => {
  const status = req.query.status ? String(req.query.status) : '';
  const rows = status
    ? await sql('SELECT * FROM invitations WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC', [req.user.id, status])
    : await sql('SELECT * FROM invitations WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id]);
  res.json({ invitations: await Promise.all(rows.map((row) => serializeInvitation(req, row))) });
});

app.post('/api/invitations', requireAuth, async (req, res) => {
  const familyMemberId = String(req.body.familyMemberId || '');
  const questionText = String(req.body.questionText || '').trim();
  const questionCategory = req.body.questionCategory ? String(req.body.questionCategory) : null;
  const questionKey = req.body.questionKey ? String(req.body.questionKey) : null;
  const member = await one('SELECT * FROM family_members WHERE id = $1 AND user_id = $2', [familyMemberId, req.user.id]);
  if (!member) return res.status(400).json({ error: 'invalid_recipient' });
  if (!questionText || questionText.length > 300) return res.status(400).json({ error: 'invalid_question' });
  const token = crypto.randomBytes(32).toString('hex');
  const invId = id();
  const stamp = now();
  await sql(`
    INSERT INTO invitations (id, user_id, family_member_id, question_text, question_category, question_key, token_hash, token_enc, status, created_at, last_shared_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10)
  `, [invId, req.user.id, member.id, questionText, questionCategory, questionKey, hashToken(token), await encryptToken(token), stamp, stamp]);
  const row = await one('SELECT * FROM invitations WHERE id = $1', [invId]);
  res.status(201).json({ invitation: await serializeInvitation(req, row) });
});

app.get('/api/invitations/:id', requireAuth, async (req, res) => {
  const row = await one('SELECT * FROM invitations WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json({ invitation: await serializeInvitation(req, row) });
});

app.post('/api/invitations/:id/revoke', requireAuth, async (req, res) => {
  const row = await one('SELECT * FROM invitations WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (row.status === 'answered') return res.status(409).json({ error: 'already_answered' });
  await sql(`UPDATE invitations SET status = 'revoked', revoked_at = $1 WHERE id = $2`, [now(), row.id]);
  const updated = await one('SELECT * FROM invitations WHERE id = $1', [row.id]);
  res.json({ invitation: await serializeInvitation(req, updated) });
});

app.post('/api/invitations/:id/resend', requireAuth, async (req, res) => {
  const row = await one('SELECT * FROM invitations WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (row.status !== 'pending') return res.status(409).json({ error: 'not_pending' });
  await sql('UPDATE invitations SET last_shared_at = $1 WHERE id = $2', [now(), row.id]);
  const updated = await one('SELECT * FROM invitations WHERE id = $1', [row.id]);
  res.json({ invitation: await serializeInvitation(req, updated) });
});

async function loadInviteByToken(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return one('SELECT * FROM invitations WHERE token_hash = $1', [hashToken(token)]);
}

app.get('/api/invite/:token', async (req, res) => {
  const inv = await loadInviteByToken(req.params.token);
  if (!inv) return res.status(404).json({ error: 'not_found' });
  if (inv.status === 'revoked') return res.status(410).json({ error: 'revoked' });
  const sender = await one('SELECT name FROM users WHERE id = $1', [inv.user_id]);
  const member = await one('SELECT name FROM family_members WHERE id = $1', [inv.family_member_id]);
  res.json({
    status: inv.status,
    senderName: sender?.name || '',
    recipientName: member?.name || '',
    questionText: inv.question_text,
    answered: inv.status === 'answered'
  });
});

app.post('/api/invite/:token/submit', upload.single('audio'), async (req, res) => {
  try {
    const inv = await loadInviteByToken(req.params.token);
    if (!inv) return res.status(404).json({ error: 'not_found' });
    if (inv.status === 'revoked') return res.status(410).json({ error: 'revoked' });
    if (inv.status === 'answered') return res.status(409).json({ error: 'already_answered' });
    if (String(req.body.consent) !== 'true') return res.status(400).json({ error: 'consent_required' });
    if (!req.file?.buffer?.length) return res.status(400).json({ error: 'audio_required' });
    const mime = mimeBase(req.file.mimetype);
    if (!ALLOWED_AUDIO.has(mime) && !mime.startsWith('audio/')) {
      return res.status(400).json({ error: 'invalid_audio' });
    }
    const durationMs = Math.max(0, Math.min(Number(req.body.durationMs) || 0, 15 * 60 * 1000));
    const recId = id();
    const fileName = `${recId}.${extForMime(mime)}`;
    const stamp = now();
    try {
      await withTransaction(async (tx) => {
        const current = (await tx.query('SELECT status FROM invitations WHERE id = $1', [inv.id])).rows[0];
        if (!current || current.status !== 'pending') {
          const err = new Error('already_answered');
          err.code = 'already_answered';
          throw err;
        }
        await tx.query(`
          INSERT INTO recordings (id, invitation_id, user_id, family_member_id, question_text, file_name, mime_type, duration_ms, size_bytes, favorite, audio_bytes, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11)
        `, [recId, inv.id, inv.user_id, inv.family_member_id, inv.question_text, fileName, mime || 'audio/webm', durationMs, req.file.size, req.file.buffer, stamp]);
        await tx.query(`UPDATE invitations SET status = 'answered', answered_at = $1 WHERE id = $2`, [stamp, inv.id]);
      });
    } catch (err) {
      if (err.code === 'already_answered' || err.code === '23505' || String(err.message).includes('unique')) {
        return res.status(409).json({ error: 'already_answered' });
      }
      throw err;
    }
    const member = await one('SELECT name FROM family_members WHERE id = $1', [inv.family_member_id]);
    await addNotification(
      inv.user_id,
      'answer_received',
      inv.id,
      recId,
      { ko: '새로운 목소리 답변이 도착했어요', en: 'A new voice answer arrived' },
      {
        ko: `${member?.name || '가족'}이 질문에 목소리로 답했어요.`,
        en: `${member?.name || 'A family member'} answered your question with their voice.`
      }
    );
    res.status(201).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'submit_failed' });
  }
});

app.get('/api/recordings', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const memberId = req.query.memberId ? String(req.query.memberId) : '';
  const favorite = req.query.favorite === '1';
  let rows = await sql(`
    SELECT id, invitation_id, user_id, family_member_id, question_text, file_name, mime_type, duration_ms, size_bytes, favorite, created_at
    FROM recordings WHERE user_id = $1 ORDER BY created_at DESC
  `, [req.user.id]);
  if (memberId) rows = rows.filter((r) => r.family_member_id === memberId);
  if (favorite) rows = rows.filter((r) => Number(r.favorite));
  let items = await Promise.all(rows.map(serializeRecording));
  if (q) {
    items = items.filter((r) =>
      r.questionText.toLowerCase().includes(q) || r.recipientName.toLowerCase().includes(q)
    );
  }
  res.json({ recordings: items });
});

app.get('/api/recordings/:id', requireAuth, async (req, res) => {
  const row = await ownedRecording(req.user.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json({ recording: await serializeRecording(row) });
});

app.get('/api/recordings/:id/audio', requireAuth, async (req, res) => {
  const row = await loadAudioBytes(req.user.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  sendAudio(req, res, { ...row, id: req.params.id }, false);
});

app.get('/api/recordings/:id/download', requireAuth, async (req, res) => {
  const row = await loadAudioBytes(req.user.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  sendAudio(req, res, { ...row, id: req.params.id }, true);
});

app.patch('/api/recordings/:id', requireAuth, async (req, res) => {
  const row = await ownedRecording(req.user.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (req.body.favorite != null) {
    await sql('UPDATE recordings SET favorite = $1 WHERE id = $2', [req.body.favorite ? 1 : 0, row.id]);
  }
  res.json({ recording: await serializeRecording(await ownedRecording(req.user.id, row.id)) });
});

app.delete('/api/recordings/:id', requireAuth, async (req, res) => {
  const row = await ownedRecording(req.user.id, req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  await sql('DELETE FROM recordings WHERE id = $1', [row.id]);
  res.json({ ok: true });
});

app.get('/api/notifications', requireAuth, async (req, res) => {
  await checkReminders(req.user);
  const rows = await sql('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.user.id]);
  const unread = await one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = $1 AND read = 0', [req.user.id]);
  res.json({
    unread: Number(unread.n),
    notifications: rows.map((n) => ({
      id: n.id,
      type: n.type,
      invitationId: n.invitation_id,
      recordingId: n.recording_id,
      titleKo: n.title_ko,
      titleEn: n.title_en,
      bodyKo: n.body_ko,
      bodyEn: n.body_en,
      read: Boolean(Number(n.read)),
      createdAt: num(n.created_at)
    }))
  });
});

app.post('/api/notifications/:id/read', requireAuth, async (req, res) => {
  await sql('UPDATE notifications SET read = 1 WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, async (req, res) => {
  await sql('UPDATE notifications SET read = 1 WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
});

app.get('/api/unanswered', requireAuth, async (req, res) => {
  const rows = await sql(`SELECT * FROM invitations WHERE user_id = $1 AND status = 'pending' ORDER BY created_at DESC`, [req.user.id]);
  res.json({ invitations: await Promise.all(rows.map((row) => serializeInvitation(req, row))) });
});

app.use('/audio', (_req, res) => res.status(404).end());
app.use('/data', (_req, res) => res.status(404).end());
app.use('/.pglite', (_req, res) => res.status(404).end());

app.use(express.static(path.join(ROOT, 'public'), { index: false, maxAge: 0 }));

app.get(['/r/:token', '/preview'], (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

app.get('/{*path}', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/auth')) return next();
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'audio_too_large' : 'upload_failed' });
  }
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

await initDb();
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Never Asked running at http://127.0.0.1:${PORT} (${storageBackend()})`);
});

async function shutdown() {
  server.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
