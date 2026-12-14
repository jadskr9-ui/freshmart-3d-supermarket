/*
 * J&A Supermarket – home page
 *   before login : info, 3D logo, "Enter the store" (asks to log in), login / sign up / forgot password, reviews, report
 *   after login  : profile, order history (+ returns), wallet (top up + history), reviews (only after buying)
 */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => '$' + (Math.round(+v * 100) / 100).toFixed(2);
const date = s => s ? new Date(String(s).replace(' ', 'T')).toLocaleDateString(getLang() === 'ar' ? 'ar-LB' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

let user = null, questions = {}, products = null, orders = [], currentPanel = null;

// ---------------------------------------------------------------- server
async function api(action, body) {
  const res = await fetch('api/account.php?action=' + action, {
    method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) { const e = new Error(tServer(data.error || t('error'))); e.field = data.field; e.code = data.code; e.status = res.status; throw e; }
  return data;
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), 3200);
}

// ---------------------------------------------------------------- language + theme
$('#langBtn').addEventListener('click', () => setLang(getLang() === 'ar' ? 'en' : 'ar'));
document.addEventListener('langchange', () => { renderUser(); fillQuestions(); loadReviews(); loadDeals(); if (currentPanel) openPanel(currentPanel); });
$('#themeBtn').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('ja_theme', dark ? 'dark' : 'light'); } catch {}
  $('#themeBtn').dataset.i18nTitle = dark ? 'theme_light' : 'theme_dark'; applyI18n($('.topbar'));
});

// ---------------------------------------------------------------- 3D logo follows the mouse
const stage = $('#logoStage'), logo = $('#logo3d');
stage.addEventListener('pointermove', e => {
  if (document.body.classList.contains('entering')) return;
  const r = stage.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  logo.style.transform = `rotateY(${x * 28}deg) rotateX(${-y * 28}deg)`;
});
stage.addEventListener('pointerleave', () => { logo.style.transform = ''; });

// ---------------------------------------------------------------- modals
function openModal(id, notice) {
  $$('.modal-bg').forEach(m => m.classList.add('hidden'));
  const m = $('#' + id);
  m.classList.remove('hidden');
  m.querySelectorAll('[data-error]').forEach(e => { e.textContent = ''; });
  m.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  const n = m.querySelector('.notice');
  if (n) { n.textContent = notice || ''; n.classList.toggle('hidden', !notice); }
  setTimeout(() => m.querySelector('input:not([type=hidden]), select, textarea')?.focus(), 50);
}
const closeModals = () => $$('.modal-bg').forEach(m => m.classList.add('hidden'));
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'); if (o) openModal(o.dataset.open);
  const sw = e.target.closest('[data-switch]'); if (sw) openModal(sw.dataset.switch);
  if (e.target.closest('[data-close]') || e.target.classList.contains('modal-bg')) closeModals();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeModals(); closeDrawer(); $('#searchResults').classList.add('hidden'); } });
document.addEventListener('click', e => {
  const eye = e.target.closest('[data-eye]'); if (!eye) return;
  const input = eye.parentElement.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  eye.setAttribute('aria-pressed', String(show));
});

/** Shows the error under the form and marks the field that is wrong. */
function formError(form, err) {
  form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid'));
  form.querySelector('[data-error]').textContent = err.message;
  const f = err.field && form.elements[err.field];
  if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); }
}
document.addEventListener('input', e => { if (e.target.matches('[aria-invalid]')) e.target.removeAttribute('aria-invalid'); });

async function submitting(form, fn) {
  const btn = form.querySelector('button:not([type=button])');
  btn.disabled = true;
  form.querySelector('[data-error]').textContent = '';
  try { await fn(); } catch (err) { formError(form, err); } finally { btn.disabled = false; }
}

// ---------------------------------------------------------------- login / sign up / forgot password
$('#loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  submitting(f, async () => {
    const d = await api('login', { login: f.elements.login.value, password: f.elements.password.value });
    setUser(d.user); closeModals(); f.reset();
    history.replaceState(null, '', 'index.html');           // stay on the home page: press the logo to enter the store
    toast(t('welcome_back', { name: d.user.full_name.split(' ')[0] }));
  });
});

function fillQuestions() {
  const sel = $('#questionSel'), v = sel.value;
  sel.innerHTML = `<option value="">${esc(t('choose'))}</option>` +
    Object.entries(questions).map(([k, q]) => `<option value="${k}">${esc(tQuestion(k, q))}</option>`).join('');
  sel.value = v;
}

$('#locBtn').addEventListener('click', () => {
  const msg = $('#locMsg'), f = $('#signupForm');
  if (!navigator.geolocation) { msg.textContent = t('location_fail'); return; }
  msg.textContent = t('locating');
  navigator.geolocation.getCurrentPosition(pos => {
    const lat = pos.coords.latitude.toFixed(5), lng = pos.coords.longitude.toFixed(5);
    f.elements.lat.value = lat; f.elements.lng.value = lng;
    msg.innerHTML = `✓ ${esc(t('location_ok', { lat, lng }))} · <a href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}" target="_blank" rel="noopener">${esc(t('view_map'))}</a>`;
    f.elements.area.focus();
  }, () => { msg.textContent = t('location_fail'); }, { enableHighAccuracy: true, timeout: 10000 });
});

// one account per phone number: check it as soon as you leave the field
const phoneInput = $('#signupForm').elements.phone;
function showPhoneTaken(on) {
  $('#phoneTaken').classList.toggle('hidden', !on);
  if (on) phoneInput.setAttribute('aria-invalid', 'true'); else phoneInput.removeAttribute('aria-invalid');
}
phoneInput.addEventListener('blur', async () => {
  if (phoneInput.value.replace(/\D/g, '').length < 7) { showPhoneTaken(false); return; }
  try { showPhoneTaken((await api('phone_check', { phone: phoneInput.value })).taken); } catch {}
});
phoneInput.addEventListener('input', () => showPhoneTaken(false));
$('#phoneLogin').addEventListener('click', () => {
  const phone = phoneInput.value;
  openModal('loginModal');
  $('#loginForm').elements.login.value = phone;
  setTimeout(() => $('#loginForm').elements.password.focus(), 60);
});

$('#signupForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  submitting(f, async () => {
    let d;
    try { d = await api('signup', Object.fromEntries(new FormData(f))); }
    catch (err) { if (err.code === 'phone_taken') { showPhoneTaken(true); phoneInput.focus(); } throw err; }
    f.reset(); $('#locMsg').textContent = '';
    // the account is ready: now log in with it
    openModal('loginModal', (d.claimed ? t('claimed') + ' ' : '') + t('account_created'));
    $('#loginForm').elements.login.value = d.phone;
    setTimeout(() => $('#loginForm').elements.password.focus(), 60);
  });
});

let forgotPhone = '';
$('#forgotForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  submitting(f, async () => {
    if ($('#forgotStep2').classList.contains('hidden')) {           // step 1: phone -> question
      const d = await api('forgot_question', { phone: f.elements.phone.value });
      forgotPhone = f.elements.phone.value;
      $('#forgotQuestion').textContent = tQuestion(d.question, questions[d.question] || d.question);
      $('#forgotStep1').classList.add('hidden'); $('#forgotStep2').classList.remove('hidden');
      $('#forgotBtn').textContent = t('reset_btn'); $('#forgotBtn').dataset.i18n = 'reset_btn';
      f.elements.answer.focus();
    } else {                                                         // step 2: answer + new password
      const d = await api('forgot_reset', { phone: forgotPhone, answer: f.elements.answer.value,
                                            password: f.elements.password.value, password2: f.elements.password2.value });
      setUser(d.user); closeModals(); resetForgot();
      toast(t('welcome_back', { name: d.user.full_name.split(' ')[0] }));
    }
  });
});
function resetForgot() {
  const f = $('#forgotForm'); f.reset();
  $('#forgotStep1').classList.remove('hidden'); $('#forgotStep2').classList.add('hidden');
  $('#forgotBtn').dataset.i18n = 'next'; $('#forgotBtn').textContent = t('next');
}
$('[data-switch="forgotModal"]').addEventListener('click', resetForgot);

$('#logoutBtn').addEventListener('click', async () => {
  await api('logout', {}).catch(() => {});
  setUser(null); closeDrawer(); toast(t('logged_out'));
});

// ---------------------------------------------------------------- report a problem
$('#reportForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  submitting(f, async () => {
    await api('report', Object.fromEntries(new FormData(f)));
    closeModals(); f.reset(); toast(t('report_sent'));
  });
});

// ---------------------------------------------------------------- enter the store (login first)
function enterStore() {
  if (!user) {                                     // guests log in first (then press the logo again)
    openModal('loginModal', t('login_needed'));
    return;
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { location.href = 'store.html'; return; }
  document.body.classList.add('entering');         // the logo grows like a door opening, then the store loads
  setTimeout(() => { location.href = 'store.html'; }, 650);
}
$('#enterBtn').addEventListener('click', enterStore);
$('#saleEnter').addEventListener('click', enterStore);
addEventListener('pageshow', () => document.body.classList.remove('entering'));   // coming back with the Back button

// ---------------------------------------------------------------- logged in / out
function setUser(u) { user = u; renderUser(); }
function renderUser() {
  const on = !!user;
  $('#guestNav').classList.toggle('hidden', on);
  $('#userNav').classList.toggle('hidden', !on);
  $('#logoutBtn').classList.toggle('hidden', !on);
  $('#meCard').classList.toggle('hidden', !on);
  $('#helloText').classList.toggle('hidden', !on);
  $$('.guest-only').forEach(el => el.classList.toggle('hidden', on));
  if (!on) return;
  const first = user.full_name.split(' ')[0];
  $('#navAvatar').textContent = user.full_name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  $('#navName').textContent = first;
  $('#navWallet').textContent = money(user.wallet);
  $('#helloText').textContent = t('hello', { name: first });
  $('#meWallet').textContent = money(user.wallet);
  $('#mePoints').textContent = user.points.toLocaleString();
  $('#mePointsWorth').textContent = t('points_worth', { v: money(user.points_value) });
  $('#meTier').textContent = user.tier;
  $('#meTier').style.color = user.tier_color;
  $('#meOrders').textContent = user.orders;
}
async function refreshUser() {
  const d = await api('status');
  questions = d.questions || {};
  setUser(d.user);
  fillQuestions();
  return d;
}

// ---------------------------------------------------------------- public reviews
async function loadReviews() {
  try {
    const d = await api('reviews');
    $('#reviewAvg').textContent = d.average ? `★ ${t('reviews_avg', { avg: d.average, n: d.count })}` : '';
    $('#reviewList').innerHTML = d.reviews.length ? d.reviews.slice(0, 9).map(r => `
      <article class="review">
        <div class="stars" aria-label="${r.rating} / 5">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
        <p>${esc(r.comment)}</p>
        <small>${esc(r.name)} · ${date(r.created_at)}</small>
      </article>`).join('') : `<p class="empty">${esc(t('reviews_none'))}</p>`;
  } catch { $('#reviewList').innerHTML = ''; }
}

// ---------------------------------------------------------------- today's sale corner (real products)
async function getProducts() {
  if (!products) {
    try { products = (await (await fetch('api/products.php')).json()).products || []; } catch { products = []; }
  }
  return products;
}
async function loadDeals() {
  const list = (await getProducts()).filter(p => p.on_sale).sort((a, b) => b.discount - a.discount || a.days_left - b.days_left).slice(0, 8);
  const light = hex => { const n = parseInt(String(hex).slice(1), 16); return ((n >> 16 & 255) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 > 150; };
  $('#deals').innerHTML = list.length ? list.map(p => `
    <article class="deal">
      <div class="deal-art" style="background:linear-gradient(160deg, ${esc(p.color)}33, ${esc(p.color)}11)">
        <span class="pack ${esc(p.shape)}" style="background:${esc(p.color)};color:${light(p.color) ? '#0f1b2d' : '#fff'}">${esc(p.brand || p.category)}</span>
        <span class="badge">-${p.discount}%</span>
      </div>
      <div class="deal-body">
        <b>${esc(`${p.brand ? p.brand + ' ' : ''}${p.name}`)}</b>
        <small>${esc(p.category)}</small>
        <div class="prices"><strong>${money(p.final_price)}</strong><s>${money(p.price)}</s></div>
      </div>
    </article>`).join('') : `<p class="deal-empty">${esc(t('sale_none'))}</p>`;
}

// ---------------------------------------------------------------- products around the logo
/** A small package in the product's own shape and colour (or the admin's photo of it). */
function packSvg(p) {
  const c = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#3b82f6';
  const n = parseInt(c.slice(1), 16), light = ((n >> 16 & 255) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 > 165;
  const edge = light ? '#9fb3cc' : 'rgba(0,0,0,.25)', band = light ? '#1d6fd8' : '#ffffff';
  const shapes = {
    bottle: `<path d="M27 6h10v7c0 3 6 5 6 11v32a4 4 0 0 1-4 4H25a4 4 0 0 1-4-4V24c0-6 6-8 6-11z" fill="${c}" stroke="${edge}" stroke-width="1.5"/>
             <rect x="26" y="2" width="12" height="6" rx="2" fill="#f5891f"/><rect x="21" y="32" width="22" height="13" fill="${band}" opacity=".85"/>`,
    can:    `<rect x="16" y="12" width="32" height="44" rx="6" fill="${c}" stroke="${edge}" stroke-width="1.5"/>
             <ellipse cx="32" cy="13" rx="16" ry="4" fill="#d5dbe3" stroke="${edge}"/><rect x="16" y="28" width="32" height="12" fill="${band}" opacity=".85"/>`,
    bag:    `<path d="M15 10h34l-2 6c3 10 3 26 0 36l2 6H15l2-6c-3-10-3-26 0-36z" fill="${c}" stroke="${edge}" stroke-width="1.5"/>
             <path d="M15 10h34M15 58h34" stroke="${edge}" stroke-width="3" stroke-dasharray="2 2"/><ellipse cx="32" cy="34" rx="11" ry="8" fill="${band}" opacity=".85"/>`,
    box:    `<rect x="14" y="10" width="36" height="46" rx="3" fill="${c}" stroke="${edge}" stroke-width="1.5"/>
             <path d="M14 18h36" stroke="${edge}"/><rect x="18" y="26" width="28" height="16" rx="2" fill="${band}" opacity=".85"/>`,
  };
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${shapes[p.shape] || shapes.box}</svg>`;
}
async function loadOrbit() {
  const all = await getProducts();
  if (!all.length) return;
  // one product from each section, the biggest discount first so the sale items show
  const bySection = {};
  for (const p of [...all].sort((a, b) => (b.discount || 0) - (a.discount || 0))) bySection[p.category] ||= p;
  const pick = Object.values(bySection).slice(0, 6);
  while (pick.length < 6) pick.push(all[pick.length % all.length]);
  document.querySelectorAll('.orbit-items .oi').forEach((tile, i) => {
    const p = pick[i];
    const name = `${p.brand ? p.brand + ' ' : ''}${p.name}`;
    tile.title = `${name} · ${money(p.final_price)}${p.on_sale ? ` (-${p.discount}%)` : ''}`;
    tile.classList.add('prod');
    tile.innerHTML = `<span class="oi-card">${p.image ? `<img src="${esc(p.image)}" alt="">` : packSvg(p)}`
      + (p.on_sale ? `<span class="oi-sale">-${p.discount}%</span>` : '') + '</span>';
  });
}

// ---------------------------------------------------------------- product search
let searchT;
$('#search').addEventListener('input', () => { clearTimeout(searchT); searchT = setTimeout(runSearch, 180); });
$('#search').addEventListener('focus', () => { if ($('#search').value.trim()) runSearch(); });
document.addEventListener('click', e => { if (!e.target.closest('.search')) $('#searchResults').classList.add('hidden'); });
async function runSearch() {
  const q = $('#search').value.trim().toLowerCase(), box = $('#searchResults');
  if (!q) { box.classList.add('hidden'); return; }
  await getProducts();
  const hits = products.filter(p => `${p.brand || ''} ${p.name} ${p.category}`.toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = hits.length ? hits.map(p => `
    <div class="sr-item">
      <span class="sw" style="background:${esc(p.color)}"></span>
      <span><b>${esc(`${p.brand ? p.brand + ' ' : ''}${p.name}`)}</b><small>${esc(p.category)} · ${esc(t('in_stock', { n: p.stock }))}</small></span>
      <span class="price">${p.on_sale ? `<span class="sale">${esc(t('on_sale', { p: p.discount }))}</span>` : ''}${money(p.final_price)}</span>
    </div>`).join('') + (user ? '' : `<p class="sr-empty">${esc(t('search_login'))}</p>`)
    : `<p class="sr-empty">${esc(t('search_none'))}</p>`;
  box.classList.remove('hidden');
}

// ---------------------------------------------------------------- side panel
const drawer = $('#drawer');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-panel]');
  if (b) { if (user) openPanel(b.dataset.panel); else openModal('loginModal'); }
});
$('#drawerClose').addEventListener('click', closeDrawer);
$('#drawerBg').addEventListener('click', closeDrawer);
function closeDrawer() {
  drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true');
  $('#drawerBg').classList.add('hidden'); currentPanel = null;
}
// while "Order history" is open and an order is on its way, it refreshes by itself every 20 seconds
let liveTimer = null;
function liveOrders() {
  clearInterval(liveTimer);
  liveTimer = setInterval(async () => {
    if (currentPanel !== 'orders' || !orders.some(o => !['delivered', 'cancelled'].includes(o.status))) return;
    const scroll = $('#drawerBody').scrollTop;
    try { await renderOrders($('#drawerBody')); $('#drawerBody').scrollTop = scroll; } catch {}
  }, 20000);
}
async function openPanel(name) {
  currentPanel = name;
  liveOrders();
  drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false');
  $('#drawerBg').classList.remove('hidden');
  $$('.drawer-tabs [data-panel]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.panel === name)));
  $('#drawerTitle').textContent = t(name === 'review' ? 'review_title' : name === 'wallet' ? 'wallet_title' : name);
  const body = $('#drawerBody');
  body.innerHTML = `<p class="small">${esc(t('loading'))}</p>`;
  try {
    if (name === 'profile') await renderProfile(body);
    if (name === 'orders') await renderOrders(body);
    if (name === 'wallet') await renderWallet(body);
    if (name === 'review') await renderReview(body);
  } catch (err) {
    if (err.status === 401) { setUser(null); closeDrawer(); openModal('loginModal'); return; }
    body.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
}

async function renderProfile(body) {
  await refreshUser();
  const u = user;
  const pct = u.next_tier ? Math.max(4, Math.min(100, 100 - u.next_tier_in / (u.next_tier_in + u.lifetime_points) * 100)) : 100;
  body.innerHTML = `
    <div class="vcard">
      <div class="top"><span>J&amp;A SUPERMARKET</span><span class="tier" style="color:#fff">${esc(u.tier)}</span></div>
      <div><small>${esc(t('points'))}</small><div class="big">${u.points.toLocaleString()}</div><small>${esc(t('points_worth', { v: money(u.points_value) }))}</small></div>
      <div class="num">${esc(u.card_number)}</div>
    </div>
    <div class="card">
      <p class="small">${u.next_tier ? esc(t('next_level', { n: u.next_tier_in.toLocaleString(), tier: u.next_tier })) : esc(t('top_level'))}</p>
      <div class="bar"><div style="width:${pct}%"></div></div>
    </div>
    <div class="card">
      <h3>${esc(t('my_details'))}</h3><br>
      <dl class="kv">
        <dt>${esc(t('full_name'))}</dt><dd>${esc(u.full_name)}</dd>
        <dt>${esc(t('phone'))}</dt><dd dir="ltr">${esc(u.phone)}</dd>
        ${u.phone2 ? `<dt>${esc(t('phone2'))}</dt><dd dir="ltr">${esc(u.phone2)}</dd>` : ''}
        ${u.email ? `<dt>${esc(t('email'))}</dt><dd dir="ltr">${esc(u.email)}</dd>` : ''}
        <dt>${esc(t('address'))}</dt><dd>${esc([u.building && `${t('building')} ${u.building}`, u.street, u.area].filter(Boolean).join(getLang() === 'ar' ? '، ' : ', ') || u.address || '—')}
          ${u.lat ? `<br><a href="https://www.openstreetmap.org/?mlat=${u.lat}&mlon=${u.lng}#map=17/${u.lat}/${u.lng}" target="_blank" rel="noopener">📍 ${esc(t('view_map'))}</a>` : ''}</dd>
        <dt>${esc(t('member_since'))}</dt><dd>${date(u.created_at)}</dd>
      </dl>
    </div>
    <button class="btn ghost full" id="panelLogout">${esc(t('logout'))}</button>`;
  $('#panelLogout').addEventListener('click', () => $('#logoutBtn').click());
}

const STATUS = s => `<span class="pill ${s}">${esc(t('status_' + s))}</span>`;

/** Order tracking line: placed -> packed -> the driver took it -> delivered (icons + text, not only colour). */
const TRACK = [
  { key: 'placed', ico: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>' },
  { key: 'packed', ico: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>' },
  { key: 'on_the_way', ico: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>' },
  { key: 'delivered', ico: '<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 15l2 2 4-4"/>' },
];
const STEP_OF = { pending: 0, paid: 0, packed: 1, on_the_way: 2, delivered: 3 };
const time = s => s ? new Date(String(s).replace(' ', 'T')).toLocaleString(getLang() === 'ar' ? 'ar-LB' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
let autoTrack = { packed: 2, on_the_way: 5, delivered: 15 };
const plusMin = (s, m) => new Date(Date.parse(String(s).replace(' ', 'T')) + m * 60000);
function tracking(o) {
  if (o.status === 'cancelled') return `<p class="track-cancel">✕ ${esc(t('track_cancelled'))}</p>`;
  const cur = STEP_OF[o.status] ?? 0, log = o.tracking || {};
  const eta = k => autoTrack[k] ? '~' + plusMin(o.created_at, autoTrack[k]).toLocaleTimeString(getLang() === 'ar' ? 'ar-LB' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  const at = { placed: log.placed || o.created_at, packed: log.packed, on_the_way: log.on_the_way, delivered: log.delivered };
  return `
    <div class="track" role="list" aria-label="${esc(t('track_title'))}">
      ${TRACK.map((s, i) => `
        <div class="tstep ${i < cur ? 'done' : i === cur ? (cur === 3 ? 'done' : 'now') : ''}" role="listitem" ${i === cur ? 'aria-current="step"' : ''}>
          <span class="tdot"><svg viewBox="0 0 24 24" aria-hidden="true">${i < cur || (i === cur && cur === 3) ? '<path d="M5 12l5 5 9-10"/>' : s.ico}</svg></span>
          <span class="tlbl"><b>${esc(t('track_' + s.key))}</b><small>${i <= cur && at[s.key] ? esc(time(at[s.key])) : esc(t('track_' + s.key + '_d')) + (eta(s.key) ? `<br><i>${esc(eta(s.key))}</i>` : '')}</small></span>
        </div>`).join('')}
    </div>
    <p class="track-now">${esc(t('track_step', { n: cur + 1 }))} · <b>${esc(t('track_' + TRACK[cur].key + '_now'))}</b></p>`;
}
async function renderOrders(body) {
  const d = await api('orders');
  orders = d.orders;
  if (d.auto_track) autoTrack = d.auto_track;
  if (!orders.length) { body.innerHTML = `<p class="empty">${esc(t('no_orders'))}</p><a class="btn primary" href="store.html">${esc(t('enter_store'))}</a>`; return; }
  body.innerHTML = `<p class="small">${esc(t('return_days', { d: d.return_days }))}</p>` + orders.map(o => {
    const left = o.items.reduce((n, i) => n + (+i.on_sale ? 0 : i.qty - i.returned_qty), 0);
    return `
    <article class="order">
      <div class="order-head"><b>${esc(t('order_n', { id: o.id }))}</b>${STATUS(o.status)}</div>
      <small class="small">${date(o.created_at)} · ${esc(t('pay_' + o.payment_method))}</small>
      ${tracking(o)}
      <ul>${o.items.map(i => `<li><span>${i.qty} × ${esc(i.name)} ${i.returned_qty ? `<span class="ret">(${esc(t('returned', { n: i.returned_qty }))})</span>` : ''}${+i.on_sale ? ` <span class="ret">(${esc(t('sale_no_return'))})</span>` : ''}</span><span>${money(i.unit_price * i.qty)}</span></li>`).join('')}</ul>
      ${o.can_return && left > 0 && o.return_until ? `<p class="note">↩ ${esc(t('return_until', { d: date(o.return_until) }))}</p>` : ''}
      ${+o.change_to_wallet > 0 ? `<p class="note">💰 ${esc(t('change_note', { v: money(o.change_to_wallet) }))}</p>` : ''}
      <div class="foot">
        <b>${esc(t('total'))}: ${money(o.total)}</b>
        <span class="btns">
          ${o.can_return && left > 0 ? `<button class="btn ghost" data-return="${o.id}">${esc(t('return_btn'))}</button>` : ''}
          ${o.status !== 'cancelled' ? (o.reviewed ? `<span class="pill">${esc(t('reviewed'))}</span>` : `<button class="btn soft" data-review="${o.id}">${esc(t('write_review'))}</button>`) : ''}
        </span>
      </div>
    </article>`;
  }).join('');
}
document.addEventListener('click', e => {
  const r = e.target.closest('[data-return]'); if (r) openReturn(+r.dataset.return);
  const v = e.target.closest('[data-review]'); if (v) { reviewOrder = +v.dataset.review; openPanel('review'); }
});

// ---- returns: choose how many of each product, the money goes to the wallet
let returning = null;
function openReturn(id) {
  const o = orders.find(x => x.id === id);
  if (!o) return;
  const share = +o.subtotal > 0 ? o.total / o.subtotal : 1;
  returning = { o, share, qty: {} };
  $('#returnTitle').textContent = t('return_title', { id: o.id });
  $('#returnLines').innerHTML = o.items.filter(i => !+i.on_sale && i.qty - i.returned_qty > 0).map(i => `
    <div class="rline">
      <span>${esc(i.name)}<small>${money(i.unit_price)} · max ${i.qty - i.returned_qty}</small></span>
      <span class="stepper">
        <button type="button" data-step="-1" data-item="${i.id}" aria-label="−">−</button>
        <output id="rq${i.id}">0</output>
        <button type="button" data-step="1" data-item="${i.id}" data-max="${i.qty - i.returned_qty}" aria-label="+">+</button>
      </span>
    </div>`).join('');
  $('#refundPreview').textContent = '';
  openModal('returnModal');
}
$('#returnLines').addEventListener('click', e => {
  const b = e.target.closest('[data-step]'); if (!b || !returning) return;
  const id = +b.dataset.item, line = returning.o.items.find(i => i.id === id);
  const max = line.qty - line.returned_qty;
  returning.qty[id] = Math.max(0, Math.min(max, (returning.qty[id] || 0) + +b.dataset.step));
  $('#rq' + id).textContent = returning.qty[id];
  const refund = returning.o.items.reduce((s, i) => s + (returning.qty[i.id] || 0) * i.unit_price * returning.share, 0);
  $('#refundPreview').textContent = refund > 0 ? `→ ${money(refund)}` : '';
});
$('#returnForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  submitting(f, async () => {
    const items = Object.entries(returning.qty).filter(([, q]) => q > 0).map(([id, qty]) => ({ id: +id, qty }));
    if (!items.length) throw new Error(t('return_none'));
    const d = await api('return_items', { order_id: returning.o.id, items });
    closeModals(); toast(t('return_done', { v: money(d.refund) }));
    await refreshUser(); openPanel('orders');
  });
});

// ---- wallet: virtual card only for the store, add money, history
const WT = { topup: 'wt_cashier', payment: 'wt_payment', change: 'wt_change', refund: 'wt_refund', adjust: 'wt_adjust' };
async function renderWallet(body) {
  const d = await api('wallet');
  await refreshUser();
  body.innerHTML = `
    <div class="vcard wallet">
      <div class="top"><span>${esc(t('wallet_card'))}</span><span>J&amp;A</span></div>
      <div><small>${esc(t('wallet_balance'))}</small><div class="big">${money(d.balance)}</div></div>
      <div class="num">${esc(user.card_number)} · <small>${esc(t('wallet_only'))}</small></div>
    </div>
    <div class="card how-in">
      <h3>${esc(t('wallet_in_title'))}</h3>
      <ul>
        <li><span class="hi">🧾</span><span><b>${esc(t('wallet_in_change'))}</b><small>${esc(t('wallet_in_change_d'))}</small></span></li>
        <li><span class="hi">💵</span><span><b>${esc(t('wallet_in_cashier'))}</b><small>${esc(t('wallet_in_cashier_d'))}</small></span></li>
        <li><span class="hi">↩️</span><span><b>${esc(t('wallet_in_return'))}</b><small>${esc(t('wallet_in_return_d'))}</small></span></li>
      </ul>
    </div>
    <h3>${esc(t('wallet_history'))}</h3>
    ${d.history.length ? `<div class="history">${d.history.map(h => `
      <div class="hrow">
        <span class="tag">${esc(t(WT[h.type] || 'wt_adjust'))}</span>
        <span>${esc(h.note || '')}<small>${date(h.created_at)}</small></span>
        <span class="amt ${+h.amount >= 0 ? 'plus' : 'minus'}">${+h.amount >= 0 ? '+' : '−'}${money(Math.abs(h.amount))}</span>
      </div>`).join('')}</div>` : `<p class="empty">${esc(t('wallet_empty'))}</p>`}`;
}

// ---- review: only for orders you bought
let reviewOrder = null;
async function renderReview(body) {
  const d = await api('orders');
  orders = d.orders;
  const open = orders.filter(o => o.status !== 'cancelled' && !o.reviewed);
  if (!orders.some(o => o.status !== 'cancelled')) { body.innerHTML = `<p class="empty">${esc(t('review_only'))}</p><a class="btn primary" href="store.html">${esc(t('enter_store'))}</a>`; return; }
  if (!open.length) { body.innerHTML = `<p class="empty">${esc(t('all_reviewed'))}</p>`; return; }
  if (!open.some(o => o.id === reviewOrder)) reviewOrder = open[0].id;
  body.innerHTML = `
    <form class="card" id="reviewForm" novalidate>
      <label><span>${esc(t('review_order'))}</span>
        <select name="order_id">${open.map(o => `<option value="${o.id}" ${o.id === reviewOrder ? 'selected' : ''}>${esc(t('order_n', { id: o.id }))} · ${date(o.created_at)} · ${money(o.total)}</option>`).join('')}</select></label>
      <label><span>${esc(t('rating'))}</span></label>
      <div class="star-input" role="radiogroup" aria-label="${esc(t('rating'))}">
        ${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="false" data-star="${n}" aria-label="${n}">★</button>`).join('')}
      </div>
      <input type="hidden" name="rating" value="0"><br>
      <label><span>${esc(t('comment'))}</span><textarea name="comment" rows="4" placeholder="${esc(t('comment_ph'))}"></textarea></label>
      <p class="error" data-error></p>
      <button class="btn primary full">${esc(t('send_review'))}</button>
    </form>`;
  const f = $('#reviewForm');
  f.addEventListener('click', e => {
    const s = e.target.closest('[data-star]'); if (!s) return;
    f.elements.rating.value = s.dataset.star;
    f.querySelectorAll('[data-star]').forEach(b => { const on = +b.dataset.star <= +s.dataset.star; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(+b.dataset.star === +s.dataset.star)); });
  });
  f.addEventListener('submit', e => {
    e.preventDefault();
    submitting(f, async () => {
      await api('review_add', { order_id: +f.elements.order_id.value, rating: +f.elements.rating.value, comment: f.elements.comment.value });
      toast(t('review_sent')); reviewOrder = null; loadReviews(); openPanel('review');
    });
  });
}

// ---------------------------------------------------------------- start
applyI18n();
refreshUser().then(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('login') && !user) openModal('loginModal', t('login_needed'));
  if (q.get('panel') && user) openPanel(q.get('panel'));
}).catch(() => {});
loadReviews();
loadDeals();
loadOrbit();
