const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const state = {
  user: null,
  locale: localStorage.getItem('na_locale') || 'ko',
  theme: localStorage.getItem('na_theme') || 'light',
  route: 'home',
  family: [],
  questions: [],
  categories: [],
  favorites: [],
  invitations: [],
  recordings: [],
  notifications: [],
  unread: 0,
  selectedMemberId: null,
  selectedCategory: '',
  currentQuestion: null,
  customText: '',
  google: { configured: false, missing: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] },
  loading: false,
  error: '',
  archiveQuery: '',
  archiveMember: '',
  archiveFav: false,
  preview: null
};

let rec = null;
let stream = null;
let chunks = [];
let blob = null;
let clock = null;
let startedAt = 0;
let elapsedBeforePause = 0;
let toastTimer = null;
let currentAudio = null;

const t = (key) => (window.I18N[state.locale] && window.I18N[state.locale][key]) || window.I18N.ko[key] || key;
const esc = (s) => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function toast(msg) {
  clearTimeout(toastTimer);
  toastEl.textContent = msg;
  toastTimer = setTimeout(() => { toastEl.textContent = ''; }, 3500);
}

function applyChrome() {
  document.documentElement.lang = state.locale;
  document.documentElement.dataset.theme = state.theme;
  document.title = `${t('brand')} · Never Asked`;
}

async function api(path, options = {}) {
  const opts = { credentials: 'include', ...options };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(path, opts);
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const err = new Error(data?.error || 'request_failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function stopMedia() {
  clearInterval(clock);
  if (rec && rec.state !== 'inactive') {
    rec.onstop = null;
    try { rec.stop(); } catch {}
  }
  rec = null;
  stream?.getTracks().forEach((tr) => tr.stop());
  stream = null;
}

function formatTime(ms) {
  const n = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

function formatDate(ts) {
  return new Date(ts).toLocaleString(state.locale === 'en' ? 'en-US' : 'ko-KR');
}

function relationLabel(rel) {
  if (rel === 'mom') return t('mom');
  if (rel === 'dad') return t('dad');
  return t('other');
}

function tapeArt() {
  return `<svg class="art" viewBox="0 0 400 220" aria-hidden="true">
    <rect x="46" y="28" width="308" height="164" rx="17" fill="#233e32"/>
    <rect x="44" y="20" width="308" height="164" rx="17" fill="#599784" stroke="#21493e" stroke-width="3"/>
    <rect x="60" y="36" width="276" height="112" rx="11" fill="#fff9e8"/>
    <path fill="#eb8765" d="M60 84H336V140H60Z"/>
    <text x="198" y="70" font-family="Georgia,serif" font-style="italic" font-size="22" text-anchor="middle" fill="#31594c">Dear family</text>
    <circle cx="140" cy="112" r="22" fill="#fff6de"/><circle cx="256" cy="112" r="22" fill="#fff6de"/>
    <circle cx="140" cy="112" r="10" fill="#214439"/><circle cx="256" cy="112" r="10" fill="#214439"/>
  </svg>`;
}

function header() {
  if (!state.user) return '';
  const nav = [
    ['home', t('ask')],
    ['archive', t('archive')],
    ['inbox', t('inbox')],
    ['family', t('family')],
    ['settings', t('settings')]
  ];
  return `<header class="app-header shell">
    <button class="brand" data-go="home"><span class="logo"><i></i><i></i><i></i><i></i></span>${esc(t('brand'))}</button>
    <nav class="main-nav">
      ${nav.map(([id, label]) => `<button class="${state.route === id ? 'on' : ''}" data-go="${id}">${esc(label)}${id === 'inbox' && state.unread ? ` <span class="badge">${state.unread}</span>` : ''}</button>`).join('')}
    </nav>
  </header>`;
}

function setRoute(route) {
  state.route = route;
  state.error = '';
  render();
}

async function refreshUserData() {
  if (!state.user) return;
  const [family, favorites, invitations, notes] = await Promise.all([
    api('/api/family'),
    api('/api/favorites'),
    api('/api/invitations'),
    api('/api/notifications')
  ]);
  state.family = family.members;
  state.favorites = favorites.favorites;
  state.invitations = invitations.invitations;
  state.notifications = notes.notifications;
  state.unread = notes.unread;
  if (!state.selectedMemberId && state.family[0]) state.selectedMemberId = state.family[0].id;
}

async function loadQuestions() {
  const data = await api(`/api/questions?locale=${state.locale}${state.selectedCategory ? `&category=${encodeURIComponent(state.selectedCategory)}` : ''}`);
  state.questions = data.questions;
  state.categories = data.categories;
  if (!state.currentQuestion && state.questions[0]) {
    state.currentQuestion = { ...state.questions[0], custom: false };
  }
}

function selectedMember() {
  return state.family.find((m) => m.id === state.selectedMemberId) || state.family[0];
}

function questionText() {
  return state.customText || state.currentQuestion?.text || '';
}

async function boot() {
  applyChrome();
  const params = new URLSearchParams(location.search);
  if (params.get('authError')) toast(t('googleError'));
  try {
    state.google = await api('/api/auth/google/status');
  } catch {
    state.google = { configured: false, missing: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] };
  }

  const inviteMatch = location.pathname.match(/^\/r\/([a-f0-9]{64})$/);
  if (inviteMatch) {
    state.route = 'invite';
    await renderInvite(inviteMatch[1], false);
    return;
  }
  if (location.pathname === '/preview') {
    const preview = JSON.parse(sessionStorage.getItem('na_preview') || 'null');
    state.route = 'invite';
    await renderInvite(null, true, preview);
    return;
  }

  try {
    const me = await api('/api/auth/me');
    state.user = me.user;
    state.locale = me.user.locale || state.locale;
    state.theme = me.user.theme || state.theme;
    applyChrome();
    await refreshUserData();
    await loadQuestions();
  } catch {
    state.user = null;
  }
  render();
}

function render() {
  applyChrome();
  if (state.route === 'invite') return;
  if (!state.user) {
    renderAuth();
    return;
  }
  const pages = {
    home: renderHome,
    archive: renderArchive,
    inbox: renderInbox,
    family: renderFamily,
    settings: renderSettings,
    share: renderShare,
    write: renderWrite
  };
  (pages[state.route] || renderHome)();
}

function renderAuth(mode = 'login') {
  app.innerHTML = `<main class="shell">
    <div class="panel">
      <div class="brand" style="justify-content:center;margin-bottom:12px"><span class="logo"><i></i><i></i><i></i><i></i></span>${esc(t('brand'))}</div>
      <h1>${esc(t('brand'))}</h1>
      <p class="muted">${esc(t('tagline'))}</p>
      ${tapeArt()}
      <section class="card auth-card">
        <div class="tabs" style="justify-content:center">
          <button class="${mode === 'login' ? 'selected' : ''}" id="tab-login">${esc(t('login'))}</button>
          <button class="${mode === 'signup' ? 'selected' : ''}" id="tab-signup">${esc(t('signup'))}</button>
        </div>
        <form id="auth-form">
          ${mode === 'signup' ? `<input class="field" name="name" placeholder="${esc(t('name'))}" required maxlength="80">` : ''}
          <input class="field" name="email" type="email" placeholder="${esc(t('email'))}" required>
          <input class="field" name="password" type="password" placeholder="${esc(t('password'))}" required minlength="8">
          <button class="main-btn" type="submit" style="width:100%">${esc(mode === 'signup' ? t('signup') : t('login'))}</button>
        </form>
        <div class="actions">
          <button class="outline" id="google-btn">${esc(t('google'))}</button>
        </div>
        ${state.google.configured ? '' : `<p class="muted">${esc(t('googleMissing'))}</p>`}
        <p class="muted">${esc(t('needAccount'))}</p>
        <div class="tabs" style="justify-content:center">
          <button data-locale="ko" class="${state.locale === 'ko' ? 'selected' : ''}">한국어</button>
          <button data-locale="en" class="${state.locale === 'en' ? 'selected' : ''}">English</button>
          <button data-theme="light" class="${state.theme === 'light' ? 'selected' : ''}">${esc(t('light'))}</button>
          <button data-theme="dark" class="${state.theme === 'dark' ? 'selected' : ''}">${esc(t('dark'))}</button>
        </div>
      </section>
    </div>
  </main>`;
  document.getElementById('tab-login').onclick = () => renderAuth('login');
  document.getElementById('tab-signup').onclick = () => renderAuth('signup');
  document.getElementById('auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const path = mode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const body = { email: fd.get('email'), password: fd.get('password'), locale: state.locale };
      if (mode === 'signup') body.name = fd.get('name');
      const data = await api(path, { method: 'POST', body });
      state.user = data.user;
      await refreshUserData();
      await loadQuestions();
      setRoute('home');
    } catch (err) {
      toast(err.data?.error === 'email_taken' ? t('emailTaken') : err.data?.error === 'weak_password' ? t('weakPassword') : t('loginFailed'));
    }
  };
  document.getElementById('google-btn').onclick = async () => {
    if (!state.google.configured) {
      toast(`${t('googleMissing')} (${(state.google.missing || []).join(', ')})`);
      return;
    }
    location.href = '/auth/google';
  };
  bindChromeToggles();
}

function bindChromeToggles() {
  document.querySelectorAll('button[data-locale]').forEach((btn) => {
    btn.onclick = async () => {
      state.locale = btn.dataset.locale;
      localStorage.setItem('na_locale', state.locale);
      if (state.user) {
        const data = await api('/api/me', { method: 'PATCH', body: { locale: state.locale } });
        state.user = data.user;
        await loadQuestions();
        await refreshUserData();
      }
      if (!state.user) renderAuth();
      else render();
    };
  });
  document.querySelectorAll('button[data-theme]').forEach((btn) => {
    btn.onclick = async () => {
      state.theme = btn.dataset.theme;
      localStorage.setItem('na_theme', state.theme);
      applyChrome();
      if (state.user) {
        const data = await api('/api/me', { method: 'PATCH', body: { theme: state.theme } });
        state.user = data.user;
      }
      if (!state.user) renderAuth();
      else render();
    };
  });
}

function bindNav() {
  document.querySelectorAll('[data-go]').forEach((btn) => {
    btn.onclick = async () => {
      const route = btn.dataset.go;
      if (route === 'archive') await loadArchive();
      if (route === 'inbox' || route === 'home') await refreshUserData();
      setRoute(route);
    };
  });
}

function renderHome() {
  const member = selectedMember();
  const isFav = state.favorites.some((f) =>
    state.currentQuestion?.custom ? f.custom && f.text === questionText() : f.questionKey === state.currentQuestion?.id
  );
  app.innerHTML = `${header()}<main class="shell">
    <div class="row"><h1>${esc(t('who'))}</h1></div>
    <div class="tabs" id="member-tabs">
      ${state.family.map((m) => `<button class="${m.id === member?.id ? 'selected' : ''}" data-member="${m.id}">${esc(m.name)}</button>`).join('')}
    </div>
    <div class="tabs" id="cat-tabs">
      <button class="${!state.selectedCategory ? 'selected' : ''}" data-cat="">${esc(t('all'))}</button>
      ${state.categories.map((c) => `<button class="${state.selectedCategory === c.id ? 'selected' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
    </div>
    <section class="card">
      <div class="tag">${esc(member?.name || '')} · ${esc(state.currentQuestion?.custom ? t('writeOwn') : (state.categories.find((c) => c.id === state.currentQuestion?.category)?.name || ''))}</div>
      <h2>${esc(questionText())}</h2>
      ${tapeArt()}
      <div class="tools">
        <button class="outline" id="random-btn">${esc(t('random'))}</button>
        <button class="outline" id="write-btn">${esc(t('writeOwn'))}</button>
        <button class="outline" id="fav-btn">${esc(isFav ? t('removeFavorite') : t('saveFavorite'))}</button>
      </div>
    </section>
    <div class="q-list">
      ${state.questions.map((q) => `<button data-qid="${q.id}">${esc(q.text)}</button>`).join('')}
    </div>
    ${state.favorites.length ? `<h2 style="font-size:22px;margin-top:24px">${esc(t('favorites'))}</h2>
      <div class="q-list">${state.favorites.map((f) => `<button data-fav="${esc(f.questionKey)}">${esc(f.text)}</button>`).join('')}</div>` : ''}
    <div class="actions">
      <button class="main-btn" id="create-link">${esc(t('createLink'))}</button>
      <button class="outline" id="preview-btn">${esc(t('preview'))}</button>
    </div>
    <p class="muted">${esc(t('homeHint'))}</p>
    ${pendingBlock()}
  </main>`;
  bindNav();
  document.querySelectorAll('[data-member]').forEach((btn) => {
    btn.onclick = () => { state.selectedMemberId = btn.dataset.member; renderHome(); };
  });
  document.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.onclick = async () => {
      state.selectedCategory = btn.dataset.cat;
      await loadQuestions();
      if (state.questions[0]) state.currentQuestion = { ...state.questions[0], custom: false };
      state.customText = '';
      renderHome();
    };
  });
  document.querySelectorAll('[data-qid]').forEach((btn) => {
    btn.onclick = () => {
      const q = state.questions.find((x) => x.id === btn.dataset.qid);
      state.currentQuestion = { ...q, custom: false };
      state.customText = '';
      renderHome();
    };
  });
  document.querySelectorAll('[data-fav]').forEach((btn) => {
    btn.onclick = () => {
      const f = state.favorites.find((x) => x.questionKey === btn.dataset.fav);
      state.currentQuestion = { id: f.questionKey, category: f.category, text: f.text, custom: f.custom };
      state.customText = f.custom ? f.text : '';
      renderHome();
    };
  });
  document.getElementById('random-btn').onclick = async () => {
    const data = await api(`/api/questions/random?locale=${state.locale}${state.selectedCategory ? `&category=${state.selectedCategory}` : ''}`);
    state.currentQuestion = { ...data.question, custom: false };
    state.customText = '';
    renderHome();
  };
  document.getElementById('write-btn').onclick = () => setRoute('write');
  document.getElementById('fav-btn').onclick = toggleFavorite;
  document.getElementById('preview-btn').onclick = () => {
    sessionStorage.setItem('na_preview', JSON.stringify({
      senderName: state.user.name,
      questionText: questionText(),
      recipientName: member?.name || ''
    }));
    window.open('/preview', '_blank');
  };
  document.getElementById('create-link').onclick = createInvitation;
  bindPendingActions();
}

function pendingBlock() {
  const pending = state.invitations.filter((i) => i.status === 'pending');
  if (!pending.length) return '';
  return `<section><h2 style="font-size:22px">${esc(t('unanswered'))}</h2>
    ${pending.map((inv) => `<div class="item">
      <div class="row"><small>${esc(inv.recipientName)} · ${esc(t('pending'))}</small></div>
      <b>${esc(inv.questionText)}</b>
      <div class="tools">
        <button class="outline" data-resend="${inv.id}">${esc(t('resend'))}</button>
        <button class="danger" data-revoke="${inv.id}">${esc(t('revoke'))}</button>
      </div>
    </div>`).join('')}
  </section>`;
}

function bindPendingActions() {
  document.querySelectorAll('[data-resend]').forEach((btn) => {
    btn.onclick = async () => {
      const data = await api(`/api/invitations/${btn.dataset.resend}/resend`, { method: 'POST', body: {} });
      state.shareInvite = data.invitation;
      setRoute('share');
    };
  });
  document.querySelectorAll('[data-revoke]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm(t('revokeConfirm'))) return;
      await api(`/api/invitations/${btn.dataset.revoke}/revoke`, { method: 'POST', body: {} });
      await refreshUserData();
      render();
    };
  });
}

async function toggleFavorite() {
  const text = questionText();
  const custom = Boolean(state.customText || state.currentQuestion?.custom);
  const key = custom
    ? state.favorites.find((f) => f.text === text)?.questionKey
    : state.currentQuestion.id;
  const exists = custom
    ? state.favorites.some((f) => f.text === text)
    : state.favorites.some((f) => f.questionKey === state.currentQuestion.id);
  try {
    if (exists) {
      const delKey = custom ? (key || state.favorites.find((f) => f.text === text).questionKey) : state.currentQuestion.id;
      await api(`/api/favorites/${encodeURIComponent(delKey)}`, { method: 'DELETE' });
    } else if (custom) {
      await api('/api/favorites', { method: 'POST', body: { customText: text } });
    } else {
      await api('/api/favorites', { method: 'POST', body: { questionKey: state.currentQuestion.id } });
    }
    await refreshUserData();
    renderHome();
  } catch {
    toast(t('error'));
  }
}

function renderWrite() {
  app.innerHTML = `${header()}<main class="shell"><div class="panel">
    <h1>${esc(t('writeOwn'))}</h1>
    <textarea id="custom-q" maxlength="300" aria-label="${esc(t('customQuestion'))}">${esc(questionText())}</textarea>
    <div class="actions">
      <button class="outline" id="cancel-write">${esc(t('cancel'))}</button>
      <button class="main-btn" id="use-write">${esc(t('useQuestion'))}</button>
    </div>
  </div></main>`;
  bindNav();
  document.getElementById('cancel-write').onclick = () => setRoute('home');
  document.getElementById('use-write').onclick = () => {
    const text = document.getElementById('custom-q').value.trim();
    if (!text) return;
    state.customText = text;
    state.currentQuestion = { id: 'custom', category: 'custom', text, custom: true };
    setRoute('home');
  };
}

async function createInvitation() {
  const member = selectedMember();
  if (!member || !questionText()) return;
  try {
    const data = await api('/api/invitations', {
      method: 'POST',
      body: {
        familyMemberId: member.id,
        questionText: questionText(),
        questionCategory: state.currentQuestion?.category || 'custom',
        questionKey: state.currentQuestion?.custom ? null : state.currentQuestion?.id
      }
    });
    state.shareInvite = data.invitation;
    await refreshUserData();
    setRoute('share');
  } catch {
    toast(t('error'));
  }
}

function inviteUrl(inv) {
  const token = String(inv?.path || inv?.link || '').split('/r/')[1];
  return token ? `${location.origin}/r/${token}` : (inv?.link || '');
}

function shareMessage(inv) {
  return `${inv.recipientName}, ${inv.questionText}\n${inviteUrl(inv)}`;
}

function renderShare() {
  const inv = state.shareInvite;
  if (!inv) return setRoute('home');
  const shareLink = inviteUrl(inv);
  const text = encodeURIComponent(shareMessage(inv));
  const url = encodeURIComponent(shareLink);
  app.innerHTML = `${header()}<main class="shell"><div class="panel">
    <h1>${esc(t('shareTitle'))}</h1>
    <section class="card"><div class="tag">${esc(inv.recipientName)}</div><h2>${esc(inv.questionText)}</h2></section>
    <p>${esc(t('shareHint'))}</p>
    <p><a href="${esc(shareLink)}" target="_blank" rel="noopener">${esc(shareLink)}</a></p>
    <div class="share-grid">
      <button class="main-btn" id="copy-link">${esc(t('copy'))}</button>
      ${navigator.share ? `<button class="outline" id="native-share">${esc(t('shareNative'))}</button>` : ''}
      <button class="btn" id="kakao-share">${esc(t('kakao'))}</button>
      <a class="btn" href="sms:?&body=${text}">${esc(t('sms'))}</a>
      <a class="btn" href="sms:?&body=${text}">${esc(t('imessage'))}</a>
      <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${text}">${esc(t('whatsapp'))}</a>
    </div>
    <div class="actions">
      <button class="outline" data-go="home">${esc(t('ask'))}</button>
      <button class="outline" data-go="archive">${esc(t('archive'))}</button>
    </div>
  </div></main>`;
  bindNav();
  document.getElementById('copy-link').onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      toast(t('copied'));
    } catch {
      prompt(t('copy'), shareLink);
    }
  };
  const native = document.getElementById('native-share');
  if (native) native.onclick = () => navigator.share({ title: t('brand'), text: shareMessage(inv), url: shareLink }).catch(() => {});
  document.getElementById('kakao-share').onclick = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: t('kakao'), text: shareMessage(inv), url: shareLink }); return; } catch {}
    }
    try { await navigator.clipboard.writeText(shareLink); toast(t('copied')); } catch { prompt(t('copy'), shareLink); }
  };
}

async function loadArchive() {
  const params = new URLSearchParams();
  if (state.archiveQuery) params.set('q', state.archiveQuery);
  if (state.archiveMember) params.set('memberId', state.archiveMember);
  if (state.archiveFav) params.set('favorite', '1');
  const data = await api(`/api/recordings?${params}`);
  state.recordings = data.recordings;
}

function renderArchive() {
  app.innerHTML = `${header()}<main class="shell">
    <h1>${esc(t('archive'))}</h1>
    <p>${esc(t('otherDevice'))}</p>
    <input class="field" id="archive-q" placeholder="${esc(t('search'))}" value="${esc(state.archiveQuery)}">
    <div class="tabs">
      <button class="${!state.archiveMember ? 'selected' : ''}" data-amember="">${esc(t('all'))}</button>
      ${state.family.map((m) => `<button class="${state.archiveMember === m.id ? 'selected' : ''}" data-amember="${m.id}">${esc(m.name)}</button>`).join('')}
      <button class="${state.archiveFav ? 'selected' : ''}" id="fav-only">${esc(t('favoritesOnly'))}</button>
    </div>
    ${state.recordings.length ? state.recordings.map(recordingCard).join('') : `<div class="state-box"><p>${esc(t('emptyArchive'))}</p><button class="main-btn" data-go="home">${esc(t('ask'))}</button></div>`}
    ${pendingBlock() || `<p class="muted">${esc(t('emptyPending'))}</p>`}
  </main>`;
  bindNav();
  bindPendingActions();
  document.getElementById('archive-q').onchange = async (e) => {
    state.archiveQuery = e.target.value.trim();
    await loadArchive();
    renderArchive();
  };
  document.querySelectorAll('[data-amember]').forEach((btn) => {
    btn.onclick = async () => {
      state.archiveMember = btn.dataset.amember;
      await loadArchive();
      renderArchive();
    };
  });
  document.getElementById('fav-only').onclick = async () => {
    state.archiveFav = !state.archiveFav;
    await loadArchive();
    renderArchive();
  };
  bindPlayers();
}

function recordingCard(rec) {
  return `<article class="item" data-rec="${rec.id}">
    <div class="row">
      <small>${esc(rec.recipientName)} · ${esc(t('submitted'))} ${esc(formatDate(rec.createdAt))}</small>
      <button class="outline" data-favrec="${rec.id}">${rec.favorite ? '★' : '☆'}</button>
    </div>
    <b>${esc(rec.questionText)}</b>
    <small>${esc(t('duration'))} ${esc(formatTime(rec.durationMs || 0))}</small>
    <div class="player">
      <audio preload="none" src="/api/recordings/${rec.id}/audio"></audio>
      <div class="player-controls">
        <button class="outline" data-play="${rec.id}">${esc(t('play'))}</button>
        <button class="outline" data-rewind="${rec.id}">${esc(t('rewind'))}</button>
        <label>${esc(t('speed'))}
          <select data-speed="${rec.id}">
            <option value="0.75">0.75x</option>
            <option value="1" selected>1x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
          </select>
        </label>
        <a class="btn outline" href="/api/recordings/${rec.id}/download">${esc(t('download'))}</a>
        <button class="danger" data-delrec="${rec.id}">${esc(t('delete'))}</button>
      </div>
    </div>
  </article>`;
}

function bindPlayers() {
  document.querySelectorAll('[data-play]').forEach((btn) => {
    btn.onclick = () => {
      const audio = btn.closest('.item').querySelector('audio');
      if (currentAudio && currentAudio !== audio) {
        currentAudio.pause();
        const other = document.querySelector(`[data-play="${currentAudio.closest('.item').dataset.rec}"]`);
        if (other) other.textContent = t('play');
      }
      currentAudio = audio;
      if (audio.paused) {
        audio.play();
        btn.textContent = t('pause');
      } else {
        audio.pause();
        btn.textContent = t('play');
      }
      audio.onended = () => { btn.textContent = t('play'); };
    };
  });
  document.querySelectorAll('[data-rewind]').forEach((btn) => {
    btn.onclick = () => {
      const audio = btn.closest('.item').querySelector('audio');
      audio.currentTime = Math.max(0, audio.currentTime - 10);
    };
  });
  document.querySelectorAll('[data-speed]').forEach((sel) => {
    sel.onchange = () => {
      sel.closest('.item').querySelector('audio').playbackRate = Number(sel.value);
    };
  });
  document.querySelectorAll('[data-favrec]').forEach((btn) => {
    btn.onclick = async () => {
      const rec = state.recordings.find((r) => r.id === btn.dataset.favrec);
      await api(`/api/recordings/${rec.id}`, { method: 'PATCH', body: { favorite: !rec.favorite } });
      await loadArchive();
      renderArchive();
    };
  });
  document.querySelectorAll('[data-delrec]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm(t('deleteRecConfirm'))) return;
      await api(`/api/recordings/${btn.dataset.delrec}`, { method: 'DELETE' });
      await loadArchive();
      renderArchive();
    };
  });
}

function renderInbox() {
  const pending = state.invitations.filter((i) => i.status === 'pending');
  app.innerHTML = `${header()}<main class="shell">
    <div class="row"><h1>${esc(t('inbox'))}</h1><button class="outline" id="read-all">${esc(t('markRead'))}</button></div>
    ${state.notifications.length ? state.notifications.map((n) => `<div class="item">
      <div class="row"><small>${esc(formatDate(n.createdAt))}</small>${n.read ? '' : '<span class="badge"> </span>'}</div>
      <b>${esc(state.locale === 'en' ? n.titleEn : n.titleKo)}</b>
      <p>${esc(state.locale === 'en' ? n.bodyEn : n.bodyKo)}</p>
      ${n.recordingId ? `<button class="outline" data-open-archive="1">${esc(t('openArchive'))}</button>` : ''}
    </div>`).join('') : `<div class="state-box"><p>${esc(t('emptyNotes'))}</p></div>`}
    <h2 style="font-size:22px;margin-top:28px">${esc(t('unanswered'))}</h2>
    ${pending.length ? pending.map((inv) => `<div class="item"><b>${esc(inv.questionText)}</b><small>${esc(inv.recipientName)}</small>
      <div class="tools"><button class="outline" data-resend="${inv.id}">${esc(t('resend'))}</button><button class="danger" data-revoke="${inv.id}">${esc(t('revoke'))}</button></div>
    </div>`).join('') : `<p class="muted">${esc(t('emptyPending'))}</p>`}
  </main>`;
  bindNav();
  bindPendingActions();
  document.getElementById('read-all').onclick = async () => {
    await api('/api/notifications/read-all', { method: 'POST', body: {} });
    await refreshUserData();
    renderInbox();
  };
  document.querySelectorAll('[data-open-archive]').forEach((btn) => {
    btn.onclick = async () => { await loadArchive(); setRoute('archive'); };
  });
}

function renderFamily() {
  app.innerHTML = `${header()}<main class="shell">
    <h1>${esc(t('family'))}</h1>
    <p>${esc(t('manageFamily'))}</p>
    ${state.family.map((m) => `<form class="item family-form" data-id="${m.id}">
      <input class="field" name="name" value="${esc(m.name)}" maxlength="80">
      <select class="field" name="relation">
        <option value="mom" ${m.relation === 'mom' ? 'selected' : ''}>${esc(t('mom'))}</option>
        <option value="dad" ${m.relation === 'dad' ? 'selected' : ''}>${esc(t('dad'))}</option>
        <option value="other" ${m.relation === 'other' ? 'selected' : ''}>${esc(t('other'))}</option>
      </select>
      <div class="tools">
        <button class="main-btn" type="submit">${esc(t('save'))}</button>
        <button class="danger" type="button" data-delmem="${m.id}">${esc(t('delete'))}</button>
      </div>
    </form>`).join('')}
    <form class="item" id="add-family">
      <h2 style="font-size:22px">${esc(t('addMember'))}</h2>
      <input class="field" name="name" placeholder="${esc(t('name'))}" required maxlength="80">
      <select class="field" name="relation">
        <option value="mom">${esc(t('mom'))}</option>
        <option value="dad">${esc(t('dad'))}</option>
        <option value="other" selected>${esc(t('other'))}</option>
      </select>
      <button class="main-btn" type="submit">${esc(t('addMember'))}</button>
    </form>
  </main>`;
  bindNav();
  document.querySelectorAll('.family-form').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      await api(`/api/family/${form.dataset.id}`, { method: 'PATCH', body: { name: fd.get('name'), relation: fd.get('relation') } });
      await refreshUserData();
      toast(t('saved'));
      renderFamily();
    };
  });
  document.querySelectorAll('[data-delmem]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm(t('deleteRecConfirm'))) return;
      await api(`/api/family/${btn.dataset.delmem}`, { method: 'DELETE' });
      await refreshUserData();
      renderFamily();
    };
  });
  document.getElementById('add-family').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/family', { method: 'POST', body: { name: fd.get('name'), relation: fd.get('relation') } });
    await refreshUserData();
    renderFamily();
  };
}

function renderSettings() {
  app.innerHTML = `${header()}<main class="shell">
    <h1>${esc(t('settings'))}</h1>
    <form class="item" id="settings-form">
      <label>${esc(t('name'))}<input class="field" name="name" value="${esc(state.user.name)}"></label>
      <label>${esc(t('language'))}
        <select class="field" name="locale">
          <option value="ko" ${state.locale === 'ko' ? 'selected' : ''}>한국어</option>
          <option value="en" ${state.locale === 'en' ? 'selected' : ''}>English</option>
        </select>
      </label>
      <label>${esc(t('theme'))}
        <select class="field" name="theme">
          <option value="light" ${state.theme === 'light' ? 'selected' : ''}>${esc(t('light'))}</option>
          <option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>${esc(t('dark'))}</option>
        </select>
      </label>
      <label class="consent"><input type="checkbox" name="reminderEnabled" ${state.user.reminderEnabled ? 'checked' : ''}> ${esc(t('reminders'))}</label>
      <label>${esc(t('reminderDays'))}
        <select class="field" name="reminderDays">
          ${[1, 2, 3, 7, 14].map((d) => `<option value="${d}" ${state.user.reminderDays === d ? 'selected' : ''}>${d} ${esc(t('days'))}</option>`).join('')}
        </select>
      </label>
      <button class="main-btn" type="submit">${esc(t('save'))}</button>
    </form>
    <div class="item">
      <p>${esc(state.user.email)}</p>
      <button class="outline" id="logout-btn">${esc(t('logout'))}</button>
      <button class="danger" id="delete-account">${esc(t('deleteAccount'))}</button>
    </div>
  </main>`;
  bindNav();
  document.getElementById('settings-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = await api('/api/me', {
      method: 'PATCH',
      body: {
        name: fd.get('name'),
        locale: fd.get('locale'),
        theme: fd.get('theme'),
        reminderEnabled: fd.get('reminderEnabled') === 'on',
        reminderDays: Number(fd.get('reminderDays'))
      }
    });
    state.user = data.user;
    state.locale = data.user.locale;
    state.theme = data.user.theme;
    localStorage.setItem('na_locale', state.locale);
    localStorage.setItem('na_theme', state.theme);
    applyChrome();
    await loadQuestions();
    toast(t('saved'));
    render();
  };
  document.getElementById('logout-btn').onclick = async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} });
    state.user = null;
    render();
  };
  document.getElementById('delete-account').onclick = async () => {
    if (!confirm(t('deleteAccountConfirm'))) return;
    await api('/api/account', { method: 'DELETE' });
    state.user = null;
    render();
  };
}

async function renderInvite(token, preview, previewData) {
  stopMedia();
  blob = null;
  document.querySelector('header')?.remove();
  if (preview) {
    if (!previewData) {
      app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><h1>${esc(t('closed'))}</h1></div></main>`;
      return;
    }
    drawParent({
      senderName: previewData.senderName,
      questionText: previewData.questionText,
      recipientName: previewData.recipientName,
      preview: true
    }, null);
    return;
  }
  app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><p>${esc(t('loading'))}</p></div></main>`;
  try {
    const data = await api(`/api/invite/${token}`);
    if (data.answered) {
      app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><h1>${esc(t('already'))}</h1><p>${esc(t('closedHint'))}</p></div></main>`;
      return;
    }
    drawParent(data, token);
  } catch (err) {
    const closed = err.status === 410;
    app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><h1>${esc(closed ? t('closed') : t('error'))}</h1><p>${esc(t('closedHint'))}</p></div></main>`;
  }
}

function drawParent(info, token) {
  app.innerHTML = `<main class="shell parent-screen">
    ${info.preview ? `<div class="banner">${esc(t('previewBanner'))}</div>` : ''}
    <p>${esc(t('from'))} ${esc(info.senderName)}</p>
    <section class="card">
      <div class="tag">${esc(info.senderName)}${esc(t('recipientAsks'))}</div>
      <h2>${esc(info.questionText)}</h2>
    </section>
    <label class="consent"><input type="checkbox" id="consent"> ${esc(t('consent'))}</label>
    <div id="controls"></div>
  </main>`;
  readyParent(info, token);
}

function readyParent(info, token) {
  const controls = document.getElementById('controls');
  controls.innerHTML = `<button class="record" id="start">${esc(t('startRecord'))}</button>
    <p class="muted">${esc(t('micHelp'))}</p>
    <div id="help"></div>`;
  document.getElementById('start').onclick = () => startRecord(info, token);
}

async function startRecord(info, token) {
  if (!document.getElementById('consent').checked) {
    toast(t('noMicConsent'));
    return;
  }
  const btn = document.getElementById('start');
  btn.disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
    rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream?.getTracks().forEach((tr) => tr.stop());
      clearInterval(clock);
      blob = new Blob(chunks, { type: rec.mimeType || chunks[0]?.type || 'audio/webm' });
      if (!blob.size) {
        readyParent(info, token);
        toast(t('error'));
      } else reviewParent(info, token);
    };
    rec.start(500);
    startedAt = Date.now();
    elapsedBeforePause = 0;
    paintRecording(info, token, false);
  } catch {
    stream?.getTracks().forEach((tr) => tr.stop());
    readyParent(info, token);
    document.getElementById('help').innerHTML = `<p>${esc(t('micFail'))}</p><input type="file" accept="audio/*" id="file-pick" aria-label="${esc(t('pickFile'))}">`;
    document.getElementById('file-pick').onchange = (e) => {
      const f = e.target.files[0];
      if (f && f.type.startsWith('audio/') && f.size < 12000000) {
        blob = f;
        reviewParent(info, token);
      } else toast(t('fileTooBig'));
    };
  }
}

function currentElapsed() {
  if (!rec) return elapsedBeforePause;
  if (rec.state === 'paused') return elapsedBeforePause;
  return elapsedBeforePause + (Date.now() - startedAt);
}

function paintRecording(info, token, paused) {
  const controls = document.getElementById('controls');
  controls.innerHTML = `<div class="time" id="clock">${formatTime(currentElapsed())}</div>
    <button class="record" id="stop">${esc(t('stopRecord'))}</button>
    <div class="actions">
      <button class="outline" id="pause">${esc(paused ? t('resumeRecord') : t('pauseRecord'))}</button>
    </div>
    <p class="muted">${esc(paused ? t('paused') : t('recordingNow'))}</p>`;
  document.getElementById('stop').onclick = () => { if (rec && rec.state !== 'inactive') rec.stop(); };
  document.getElementById('pause').onclick = () => {
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      elapsedBeforePause += Date.now() - startedAt;
      paintRecording(info, token, true);
    } else if (rec.state === 'paused') {
      rec.resume();
      startedAt = Date.now();
      paintRecording(info, token, false);
    }
  };
  clearInterval(clock);
  clock = setInterval(() => {
    const el = document.getElementById('clock');
    if (el) el.textContent = formatTime(currentElapsed());
    if (currentElapsed() >= 300000 && rec && rec.state === 'recording') rec.stop();
  }, 250);
}

function reviewParent(info, token) {
  const url = URL.createObjectURL(blob);
  const durationMs = currentElapsed() || 0;
  document.getElementById('controls').innerHTML = `<h1>${esc(t('listenAgain'))}</h1>
    <audio controls src="${url}"></audio>
    <div class="actions">
      ${info.preview ? '' : `<button class="main-btn" id="send">${esc(t('sendAnswer'))}</button>`}
      <button class="outline" id="again">${esc(t('rerecord'))}</button>
    </div>`;
  document.getElementById('again').onclick = () => {
    blob = null;
    drawParent(info, token);
  };
  const send = document.getElementById('send');
  if (!send) return;
  send.onclick = async () => {
    if (!document.getElementById('consent').checked) {
      toast(t('noMicConsent'));
      return;
    }
    send.disabled = true;
    send.textContent = t('sending');
    try {
      const fd = new FormData();
      fd.append('audio', blob, `answer.${(blob.type || '').includes('mp4') ? 'm4a' : 'webm'}`);
      fd.append('consent', 'true');
      fd.append('durationMs', String(Math.round(durationMs)));
      await api(`/api/invite/${token}/submit`, { method: 'POST', body: fd });
      app.innerHTML = `<main class="shell parent-screen"><section class="card"><h1>${esc(t('thanks'))}</h1><p>${esc(t('thanksHint'))}</p></section></main>`;
    } catch (err) {
      send.disabled = false;
      send.textContent = t('sendAnswer');
      if (err.status === 409) {
        app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><h1>${esc(t('already'))}</h1></div></main>`;
      } else if (err.status === 410) {
        app.innerHTML = `<main class="shell parent-screen"><div class="state-box"><h1>${esc(t('closed'))}</h1></div></main>`;
      } else toast(t('error'));
    }
  };
}

window.addEventListener('pagehide', stopMedia);
boot();
