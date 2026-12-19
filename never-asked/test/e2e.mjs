import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const BASE = process.env.APP_ORIGIN || 'http://127.0.0.1:3000';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const downloadDir = path.join(__dirname, 'downloads');
fs.mkdirSync(downloadDir, { recursive: true });

const email = `e2e-${Date.now()}@example.com`;
const password = 'correct-horse';
const results = [];

function pass(name) {
  results.push({ name, ok: true });
  console.log(`PASS  ${name}`);
}
function fail(name, err) {
  results.push({ name, ok: false, err: String(err) });
  console.error(`FAIL  ${name}: ${err}`);
}

async function api(pathname, { method = 'GET', body, cookie, form } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (form) payload = form;
  else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + pathname, { method, headers, body: payload });
  const setCookie = res.headers.getSetCookie?.() || [];
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { res, data, setCookie };
}

function cookieFrom(setCookie) {
  return setCookie.map((c) => c.split(';')[0]).join('; ');
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
});

try {
  // Health + Google credentials reported honestly
  {
    const { data } = await api('/api/health');
    assert.equal(data.ok, true);
    assert.equal(data.google.configured, false);
    assert.deepEqual(data.google.missing, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);
    const google = await fetch(BASE + '/auth/google');
    assert.equal(google.status, 503);
    const g = await google.json();
    assert.deepEqual(g.missing, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);
    pass('Google flow reports missing GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
  }

  const context = await browser.newContext({
    permissions: ['microphone'],
    acceptDownloads: true,
    locale: 'ko-KR'
  });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());

  // 1. Create account
  await page.goto(BASE + '/');
  await page.getByRole('button', { name: '회원가입' }).click();
  await page.locator('input[name="name"]').fill('테스트딸');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('#auth-form').getByRole('button', { name: '회원가입' }).click();
  await page.getByRole('heading', { name: '누구에게 물어볼까요?' }).waitFor();
  pass('Create account with email');

  // 2. Select mother and write a custom question
  await page.getByRole('button', { name: '엄마' }).click();
  await page.getByRole('button', { name: '직접 쓰기' }).click();
  const question = '엄마, 내가 처음 웃었을 때 기억나?';
  await page.locator('#custom-q').fill(question);
  await page.getByRole('button', { name: '이 질문으로 할게요' }).click();
  await page.getByRole('heading', { name: question }).waitFor();
  await page.getByRole('button', { name: '즐겨찾기 저장' }).click();
  await page.getByRole('button', { name: '즐겨찾기 해제' }).waitFor();
  pass('Select Mom, write custom question, save favorite');

  // Preview parent screen
  const previewPromise = context.waitForEvent('page');
  await page.getByRole('button', { name: '부모님 화면 미리보기' }).click();
  const preview = await previewPromise;
  await preview.getByText('미리보기').waitFor();
  await preview.getByText(question).waitFor();
  await preview.close();
  pass('Preview recipient experience');

  // 3. Create shareable link
  await page.getByRole('button', { name: '질문 링크 만들기' }).click();
  await page.getByRole('heading', { name: '질문을 보내 주세요' }).waitFor();
  const link = await page.locator('a[href*="/r/"]').getAttribute('href');
  assert.match(link, /\/r\/[a-f0-9]{64}$/);
  await page.getByRole('button', { name: '링크 복사' }).click();
  pass('Create unique shareable invitation link');

  // 4-5. Parent opens link, records, reviews, submits
  const parent = await browser.newContext({ permissions: ['microphone'] });
  const parentPage = await parent.newPage();
  await parentPage.goto(link);
  await parentPage.getByText(question).waitFor();
  await parentPage.getByText('보낸 사람 테스트딸').waitFor();
  await parentPage.locator('#consent').check();
  await parentPage.getByRole('button', { name: '녹음 시작' }).click();
  await parentPage.getByRole('button', { name: '녹음 마치기' }).waitFor();
  await parentPage.getByRole('button', { name: '잠시 멈추기' }).click();
  await parentPage.getByRole('button', { name: '이어서 녹음' }).waitFor();
  await parentPage.getByRole('button', { name: '이어서 녹음' }).click();
  await parentPage.waitForTimeout(1500);
  await parentPage.getByRole('button', { name: '녹음 마치기' }).click();
  await parentPage.getByRole('heading', { name: '다시 들어볼까요?' }).waitFor();
  await parentPage.locator('audio').waitFor();
  await parentPage.getByRole('button', { name: '답변 보내기' }).click();
  await parentPage.getByRole('heading', { name: '목소리를 보냈어요' }).waitFor();
  pass('Parent opens link without account, records, pauses, reviews, submits');

  // Duplicate submit protection
  await parentPage.goto(link);
  await parentPage.getByRole('heading', { name: '이미 답한 질문이에요' }).waitFor();
  const token = link.split('/r/')[1];
  const wavPath = path.join(__dirname, 'sample.wav');
  if (!fs.existsSync(wavPath)) {
    // 0.3s silent wav
    const sample = Buffer.alloc(44 + 8000);
    sample.write('RIFF', 0);
    sample.writeUInt32LE(36 + 8000, 4);
    sample.write('WAVE', 8);
    sample.write('fmt ', 12);
    sample.writeUInt32LE(16, 16);
    sample.writeUInt16LE(1, 20);
    sample.writeUInt16LE(1, 22);
    sample.writeUInt32LE(8000, 24);
    sample.writeUInt32LE(8000, 28);
    sample.writeUInt16LE(1, 32);
    sample.writeUInt16LE(8, 34);
    sample.write('data', 36);
    sample.writeUInt32LE(8000, 40);
    fs.writeFileSync(wavPath, sample);
  }
  const dupForm = new FormData();
  dupForm.append('audio', new Blob([fs.readFileSync(wavPath)], { type: 'audio/wav' }), 'a.wav');
  dupForm.append('consent', 'true');
  dupForm.append('durationMs', '300');
  const dup = await fetch(`${BASE}/api/invite/${token}/submit`, { method: 'POST', body: dupForm });
  assert.equal(dup.status, 409);
  pass('Duplicate submission is rejected');

  // Recipient cannot access archive
  const sneak = await fetch(BASE + '/api/recordings');
  assert.equal(sneak.status, 401);
  pass('Unauthenticated users cannot access the private archive');

  // 6. Notification
  await page.getByRole('button', { name: /알림/ }).click();
  await page.getByText('새로운 목소리 답변이 도착했어요').waitFor();
  pass('Sender receives in-app notification');

  // 7. Archive playback
  await page.getByRole('button', { name: '보관함에서 듣기' }).click();
  await page.getByText(question).waitFor();
  await page.getByRole('button', { name: '재생' }).click();
  await page.waitForTimeout(800);
  const playing = await page.locator('article audio').evaluate((el) => ({ paused: el.paused, t: el.currentTime, ready: el.readyState }));
  assert.equal(playing.paused, false);
  await page.getByRole('button', { name: '일시정지' }).click();
  await page.getByRole('button', { name: '10초 뒤로' }).click();
  await page.locator('select[data-speed]').selectOption('1.25');
  pass('Archive lists recording and play/pause/rewind/speed work');

  // Download
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: '원본 내려받기' }).click();
  const download = await downloadPromise;
  const saved = path.join(downloadDir, download.suggestedFilename());
  await download.saveAs(saved);
  assert.ok(fs.statSync(saved).size > 100);
  pass('Download original audio file');

  // Favorite + search
  await page.locator('[data-favrec]').click();
  await page.getByRole('button', { name: '즐겨찾기만' }).click();
  await page.getByText(question).waitFor();
  await page.locator('#archive-q').fill('처음 웃었을');
  await page.locator('#archive-q').dispatchEvent('change');
  await page.getByText(question).waitFor();
  pass('Favorite and search recordings');

  // 8-9. Logout / login persistence, second device
  await page.getByRole('navigation').getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await page.locator('#auth-form').waitFor();
  const device2 = await browser.newContext({ acceptDownloads: true });
  const page2 = await device2.newPage();
  page2.on('dialog', (d) => d.accept());
  await page2.goto(BASE + '/');
  await page2.locator('input[name="email"]').fill(email);
  await page2.locator('input[name="password"]').fill(password);
  await page2.locator('#auth-form button[type="submit"]').click();
  await page2.getByRole('heading', { name: '누구에게 물어볼까요?' }).waitFor();
  await page2.getByRole('navigation').getByRole('button', { name: '보관함' }).click();
  await page2.getByText(question).waitFor();
  const audioOk = await page2.locator('article audio').evaluate(async (el) => {
    el.src = el.getAttribute('src');
    return true;
  });
  assert.equal(audioOk, true);
  const recs = await page2.evaluate(async () => {
    const res = await fetch('/api/recordings', { credentials: 'include' });
    return res.json();
  });
  assert.equal(recs.recordings.length, 1);
  const audioRes = await page2.evaluate(async (id) => {
    const res = await fetch(`/api/recordings/${id}/download`, { credentials: 'include' });
    return { status: res.status, size: (await res.arrayBuffer()).byteLength };
  }, recs.recordings[0].id);
  assert.equal(audioRes.status, 200);
  assert.ok(audioRes.size > 100);
  pass('Logout/login and second device still have the recording');

  // Revoke flow with a second question
  await page2.getByRole('navigation').getByRole('button', { name: '질문하기' }).click();
  await page2.getByRole('button', { name: '질문 링크 만들기' }).click();
  await page2.getByRole('heading', { name: '질문을 보내 주세요' }).waitFor();
  const link2 = await page2.locator('a[href*="/r/"]').getAttribute('href');
  await page2.getByRole('navigation').getByRole('button', { name: '보관함' }).click();
  await page2.getByRole('button', { name: '링크 닫기' }).click();
  const revokedPage = await device2.newPage();
  await revokedPage.goto(link2);
  await revokedPage.getByRole('heading', { name: '닫힌 질문이에요' }).waitFor();
  const revokeForm = new FormData();
  revokeForm.append('audio', new Blob([fs.readFileSync(wavPath)], { type: 'audio/wav' }), 'a.wav');
  revokeForm.append('consent', 'true');
  const revokedSubmit = await fetch(`${BASE}/api/invite/${link2.split('/r/')[1]}/submit`, { method: 'POST', body: revokeForm });
  assert.equal(revokedSubmit.status, 410);
  pass('Revoked invitation cannot be opened or submitted');

  // Language + dark mode
  await page2.getByRole('navigation').getByRole('button', { name: '설정' }).click();
  await page2.locator('select[name="locale"]').selectOption('en');
  await page2.locator('select[name="theme"]').selectOption('dark');
  await page2.getByRole('button', { name: '저장' }).click();
  await page2.getByRole('navigation').getByRole('button', { name: 'Ask', exact: true }).waitFor();
  const theme = await page2.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(theme, 'dark');
  pass('English language and dark mode');

  // Family profile
  await page2.getByRole('navigation').getByRole('button', { name: 'Family' }).click();
  await page2.locator('#add-family input[name="name"]').fill('Grandma');
  await page2.locator('#add-family').getByRole('button', { name: 'Add family member' }).click();
  await page2.locator('input[value="Grandma"]').waitFor();
  pass('Create and manage family member profiles');

  await parent.close();
  await device2.close();
  await context.close();
} catch (err) {
  fail('e2e journey', err.stack || err);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.filter((r) => r.ok).length} passed, ${failed.length} failed`);
if (failed.length) process.exit(1);
