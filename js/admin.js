import { logout } from './faceid.js';
import { loadFaceModels, startCamera, stopCamera, scanFace, registerFace, pinLogin, faceLogin, authStatus, cameraSupported } from './faceid.js';

const $ = s => document.querySelector(s);
const money = v => '$' + Number(v).toFixed(2);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let products = [];

async function api(action, body) {
  const res = await fetch('api/admin.php?action=' + action, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (res.status === 401) { showDenied(); throw new Error('Admin access only'); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function showDenied() {
  $('#panel').classList.add('hidden');
  $('#denied').classList.remove('hidden');
  setTimeout(() => $('#staffPin').focus(), 50);
  authStatus().then(s => {                     // Face ID only if a face was registered and the camera can be used
    $('#staffFaceBtn').classList.toggle('hidden', !s.has_face || !cameraSupported());
    document.querySelector('.staff-or').classList.toggle('hidden', !s.has_face || !cameraSupported());
  }).catch(() => {});
}

// ---------- staff login (PIN keypad or Face ID) ----------
const pinInput = $('#staffPin');
const drawDots = () => {                       // one dot per digit typed (at least 4 shown)
  const n = pinInput.value.length;
  $('#staffDots').innerHTML = Array.from({ length: Math.max(4, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
};
pinInput.addEventListener('input', () => { pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 12); $('#staffError').textContent = ''; drawDots(); });
$('#staffKeys').addEventListener('click', e => {
  const k = e.target.closest('[data-k]')?.dataset.k;
  if (!k) return;
  pinInput.value = k === 'del' ? pinInput.value.slice(0, -1) : (pinInput.value + k).slice(0, 12);
  $('#staffError').textContent = ''; drawDots();
});
drawDots();
async function staffIn(promise) {
  try {
    await promise;
    stopCamera($('#staffVideo'));
    $('#denied').classList.add('hidden');
    start();                                     // open the panel
  } catch (err) {
    $('#staffError').textContent = err.message;
    $('.staff-card').classList.remove('shake'); void $('.staff-card').offsetWidth; $('.staff-card').classList.add('shake');
    pinInput.value = ''; drawDots();
  }
}
$('#staffPinForm').addEventListener('submit', e => {
  e.preventDefault();
  if (pinInput.value.length < 4) { $('#staffError').textContent = 'Enter your PIN (at least 4 digits).'; return; }
  staffIn(pinLogin(pinInput.value));
});
$('#staffFaceBtn').addEventListener('click', async () => {
  $('#staffCam').classList.remove('hidden'); $('#staffFaceBtn').classList.add('hidden');
  const msg = $('#staffFaceMsg');
  try {
    msg.textContent = 'Starting the camera…';
    await startCamera($('#staffVideo'));
    msg.textContent = 'Loading Face ID…';
    await loadFaceModels();
    const d = await scanFace($('#staffVideo'), { onProgress: (p, m) => { msg.textContent = m; } });
    msg.textContent = 'Checking…';
    await staffIn(faceLogin(d));
  } catch (err) { msg.textContent = err.message; }
});
$('#staffFaceStop').addEventListener('click', () => {
  stopCamera($('#staffVideo'));
  $('#staffCam').classList.add('hidden'); $('#staffFaceBtn').classList.remove('hidden');
});

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- tabs ----------
const loaders = { dashboard: loadStats, products: loadProducts, stock: loadStock, sale: loadProducts, orders: loadOrders,
                  customers: () => { loadCustomers(); loadTiers(); }, store: loadStore, messages: loadMessages, security: () => { loadFaces(); loadLogins(); } };
document.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('hidden', t.id !== 'tab-' + btn.dataset.tab));
  loaders[btn.dataset.tab]();
}));

// ---------- dashboard ----------
const STAT_ICON = {
  money: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  orders: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  today: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  tag: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 17h.01"/>',
  down: '<path d="M3 7l6 6 4-4 8 8"/><path d="M21 11v6h-6"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M17 4a4 4 0 0 1 0 8M22 21c0-3-2-5-5-6"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
};
async function loadStats() {
  const s = await api('stats');
  const n = v => (+v).toLocaleString('en-US');
  // icon + colour per number; problems are red only when there really is one
  const box = (label, val, icon, tone) => `<div class="stat tone-${tone}"><span class="s-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${STAT_ICON[icon]}</svg></span>`
    + `<div><span class="s-lbl">${label}</span><b>${val}</b></div></div>`;
  $('#stats').innerHTML =
    box('Revenue (paid)', money(s.revenue), 'money', 'green') + box('Orders', n(s.orders), 'orders', 'blue') +
    box('Pending orders', n(s.pending), 'clock', +s.pending ? 'orange' : 'calm') + box('Orders today', n(s.today_orders), 'today', 'blue') +
    box('Products', n(s.products), 'box', 'blue') + box('In sale corner', n(s.on_sale), 'tag', 'orange') +
    box('Expired', n(s.expired), 'alert', +s.expired ? 'red' : 'calm') + box('Low stock (<10)', n(s.low_stock), 'down', +s.low_stock ? 'red' : 'calm') +
    box('Card members', n(s.members), 'users', 'violet') + box('Unspent points', n(s.points_out), 'star', 'orange');
  const maxT = Math.max(1, ...s.tiers.map(t => +t.members));
  $('#tierBars').innerHTML = s.tiers.map(t => `
    <div class="bar-row"><span>${esc(t.name)}</span>
      <div class="bar"><div style="width:${t.members / maxT * 100}%;background:${t.color}"></div></div><b>${t.members}</b></div>`).join('');
  const maxP = Math.max(1, ...s.top_products.map(p => +p.sold));
  $('#topProducts').innerHTML = s.top_products.length ? s.top_products.map(p => `
    <div class="bar-row"><span>${esc(p.name)}</span>
      <div class="bar"><div style="width:${p.sold / maxP * 100}%;background:linear-gradient(90deg,#1d6fd8,#f5891f)"></div></div><b>${p.sold}</b></div>`).join('')
    : '<p class="small">No sales yet.</p>';
}

// ---------- customers & loyalty cards ----------
let customers = [];
async function loadCustomers() {
  customers = await api('customers');
  renderCustomers();
}
function renderCustomers() {
  const q = $('#custSearch').value.toLowerCase();
  const list = customers.filter(c => (c.full_name + c.card_number + c.phone).toLowerCase().includes(q));
  $('#custTable').innerHTML = list.length ? `<tr><th>Card</th><th>Name</th><th>Phone</th><th>Level</th><th>Points</th><th>Lifetime</th><th>Spent</th><th>Wallet</th><th>Orders</th><th></th></tr>` +
    list.map(c => `<tr>
      <td><b style="font-family:monospace">${esc(c.card_number)}</b></td><td>${esc(c.full_name)}${+c.has_account ? '' : ' <small title="Card made at the cashier, no online account yet" style="color:#94a3b8">(no account)</small>'}</td><td>${esc(c.phone)}</td>
      <td><span class="pill" style="background:${c.tier_color};color:#fff">${esc(c.tier)}</span></td>
      <td><b>${(+c.points).toLocaleString()}</b></td><td>${(+c.lifetime_points).toLocaleString()}</td>
      <td>${money(c.total_spent)}</td><td><b>${money(c.wallet_balance || 0)}</b></td><td>${c.orders}</td>
      <td><button class="icon-btn" data-hist="${c.id}">📜</button><button class="icon-btn" data-bonus="${c.id}">⭐</button><button class="icon-btn" data-delcust="${c.id}">🗑️</button></td>
    </tr>`).join('') : '<tr><td style="padding:24px;color:#64748b">No customers.</td></tr>';
}
$('#custSearch').addEventListener('input', renderCustomers);
$('#custTable').addEventListener('click', async e => {
  const hist = e.target.closest('[data-hist]'), bonus = e.target.closest('[data-bonus]'), del = e.target.closest('[data-delcust]');
  if (hist) {
    const c = customers.find(x => x.id == hist.dataset.hist);
    const rows = await api('customer_history&id=' + c.id);
    const box = $('#custHistory');
    box.innerHTML = `<h2>Points history – ${esc(c.full_name)} (${esc(c.card_number)})</h2>
      <table><tr><th>Date</th><th>Type</th><th>Points</th><th>Note</th></tr>${rows.map(r => `
        <tr><td>${r.created_at}</td><td>${r.type}</td>
        <td style="color:${r.points < 0 ? '#dc2626' : '#16a34a'};font-weight:700">${r.points > 0 ? '+' : ''}${r.points}</td>
        <td>${esc(r.note)}${r.order_id ? ' (order #' + r.order_id + ')' : ''}</td></tr>`).join('')}</table>`;
    box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth' });
  }
  if (bonus) {
    const c = customers.find(x => x.id == bonus.dataset.bonus);
    const f = $('#bonusForm'); f.reset();
    f.elements.id.value = c.id;
    $('#bonusWho').textContent = `${c.full_name} · ${c.card_number} · ${c.points} points now`;
    $('#bonusModal').classList.remove('hidden');
  }
  if (del) {
    const c = customers.find(x => x.id == del.dataset.delcust);
    if (!confirm(`Delete the card of ${c.full_name}? Their points and history will be lost. This cannot be undone.`)) return;
    await api('delete_customer', { id: c.id });
    toast('Card deleted'); loadCustomers();
  }
});
$('#bonusForm').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('bonus_points', Object.fromEntries(new FormData(e.target)));
    $('#bonusModal').classList.add('hidden');
    toast('Points updated'); loadCustomers();
  } catch (err) { toast(err.message); }
});

// ---------- Face ID ----------
async function loadFaces() {
  const list = await api('faces');
  $('#faceList').innerHTML = list.length ? list.map(f => `
    <div class="fp-row"><span>😀 <b>${esc(f.label)}</b> <small style="color:#64748b">added ${f.created_at}${f.last_used ? ' · last used ' + f.last_used : ''}</small></span>
      <button class="icon-btn" data-face="${f.id}">Remove</button></div>`).join('')
    : '<p class="small">No face registered yet.</p>';
}
$('#faceList').addEventListener('click', async e => {
  const id = e.target.dataset.face;
  if (!id || !confirm('Remove this face? It will no longer open the staff door.')) return;
  await api('delete_face', { id });
  loadFaces();
});
const faceVideo = $('#faceVideo');
function closeFaceModal() { stopCamera(faceVideo); $('#faceModal').classList.add('hidden'); }
$('#faceClose').addEventListener('click', closeFaceModal);
$('#addFace').addEventListener('click', async () => {
  const label = prompt('Name for this face', 'Store manager');
  if (label === null) return;
  const box = $('#faceBox'), ring = $('#faceRing'), msg = $('#faceMsg');
  const set = (cls, text, k) => { box.className = 'facebox ' + cls; msg.textContent = text; if (k !== undefined) ring.style.strokeDashoffset = 296 * (1 - k); };
  $('#faceModal').classList.remove('hidden');
  try {
    set('', 'Loading Face ID…', 0);
    await loadFaceModels();
    await startCamera(faceVideo);
    const desc = await scanFace(faceVideo, { samples: 6, timeout: 20000, onProgress: (k, t) => set('scanning', t, k) });
    await registerFace(desc, label || 'Face');
    set('ok', '✅ Face saved!', 1);
    setTimeout(closeFaceModal, 1200);
    loadFaces();
  } catch (err) {
    stopCamera(faceVideo);
    set('fail', '❌ ' + (err.name === 'NotAllowedError' ? 'Camera permission was refused.' : err.message));
  }
});

// ---------- products ----------
function statusPill(p) {
  if (p.expired) return '<span class="pill exp">EXPIRED</span>';
  if (p.on_sale) return `<span class="pill sale">SALE -${p.discount}%</span>`;
  if (p.stock < 10) return '<span class="pill low">Low stock</span>';
  return '<span class="pill ok">On shelf</span>';
}
const expText = p => p.expiry_date ? `${p.expiry_date} <small style="color:#64748b">(${p.days_left < 0 ? 'expired' : p.days_left + ' d'})</small>` : '—';

function productRows(list, actions = true) {
  if (!list.length) return '<tr><td style="padding:24px;color:#64748b">Nothing here.</td></tr>';
  return `<tr><th>Product</th><th>Category</th><th>Price</th><th>Final</th><th>Stock</th><th>Expiry</th><th>Status</th>${actions ? '<th></th>' : ''}</tr>` +
    list.map(p => `<tr>
      <td>${thumb(p)}${esc(fullName(p))} <small style="color:#94a3b8">${p.shape}</small></td>
      <td>${esc(p.category)}</td><td>${money(p.price)}</td>
      <td>${p.on_sale ? `<b style="color:#dc2626">${money(p.final_price)}</b>` : money(p.final_price)}</td>
      <td>${p.stock}</td><td>${expText(p)}</td><td>${statusPill(p)}</td>
      ${actions ? `<td><button class="icon-btn" data-stock="${p.id}" title="Add stock">🚚</button><button class="icon-btn" data-edit="${p.id}">✏️</button><button class="icon-btn" data-del="${p.id}">🗑️</button></td>` : ''}
    </tr>`).join('');
}

async function loadProducts() {
  products = await api('products');
  renderProducts();
  $('#saleTable').innerHTML = productRows(products.filter(p => p.on_sale).sort((a, b) => a.days_left - b.days_left));
  $('#expiredTable').innerHTML = productRows(products.filter(p => p.expired));
  $('#catList').innerHTML = [...new Set(products.map(p => p.category))].map(c => `<option value="${esc(c)}">`).join('');
}

/** "Tannourine Mineral Water 1.5L" */
const fullName = p => `${p.brand ? p.brand + ' ' : ''}${p.name}`;
/** small photo (or colour dot) in front of a product name */
const thumb = p => p.image ? `<img class="p-thumb" src="${p.image}" alt="">` : `<span class="dot" style="background:${p.color}"></span>`;

function renderProducts() {
  const q = $('#search').value.toLowerCase();
  $('#productTable').innerHTML = productRows(products.filter(p => (fullName(p) + ' ' + p.category).toLowerCase().includes(q)));
}
$('#search').addEventListener('input', renderProducts);

document.addEventListener('click', async e => {
  const edit = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  const stk = e.target.closest('[data-stock]'), hist = e.target.closest('[data-moves]');
  if (stk) openStockForm(products.find(p => p.id === +stk.dataset.stock));
  if (hist) loadMoves(products.find(p => p.id === +hist.dataset.moves));
  if (edit) openProductForm(products.find(p => p.id === +edit.dataset.edit));
  if (del) {
    const p = products.find(x => x.id === +del.dataset.del);
    if (!confirm(`Delete "${fullName(p)}"? This cannot be undone.`)) return;
    await api('delete_product', { id: p.id });
    toast('Product deleted'); loaders[document.querySelector('[data-tab].active').dataset.tab]();
  }
});

const form = $('#productForm');
function openProductForm(p = null) {
  form.reset();
  $('#pmError').textContent = '';
  $('#pmTitle').textContent = p ? 'Edit product' : 'Add product';
  form.elements.id.value = p?.id || '';
  if (p) for (const k of ['name', 'brand', 'category', 'price', 'stock', 'expiry_date', 'color', 'shape']) form.elements[k].value = p[k] ?? '';
  setPhoto(p?.image || '');
  salePreview();
  $('#productModal').classList.remove('hidden');
}
$('#newProduct').addEventListener('click', () => openProductForm());
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('.overlay').classList.add('hidden')));

function salePreview() {
  const el = $('#salePreview');
  const d = form.elements.expiry_date.value;
  if (!d) { el.textContent = 'No expiry date: this product will never go on sale.'; return; }
  const days = Math.round((new Date(d + 'T00:00') - new Date(new Date().toDateString())) / 86400000);
  if (days < 0) { el.innerHTML = '<b style="color:#dc2626">Already expired – it will be hidden from the store.</b>'; return; }
  const rule = Object.entries(window.SALE_RULES || {}).find(([max]) => days <= +max);
  el.innerHTML = rule
    ? `<b style="color:#dc2626">${days} days left → goes to the Sale Corner at ${rule[1]}% off.</b>`
    : `${days} days left – normal price (it will move to the sale corner automatically later).`;
}
form.elements.expiry_date.addEventListener('input', salePreview);

// ---------- product photo: made small (max 512 px JPEG) in the browser, then saved with the product ----------
function setPhoto(dataUrl) {
  form.elements.image.value = dataUrl;
  $('#photoPreview').innerHTML = dataUrl ? `<img src="${dataUrl}" alt="Product photo">` : '<span>No photo<br><small>a label is drawn</small></span>';
  $('#photoRemove').classList.toggle('hidden', !dataUrl);
}
$('#photoFile').addEventListener('change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) { $('#pmError').textContent = 'Please choose an image (JPG or PNG).'; return; }
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 512 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    setPhoto(c.toDataURL('image/jpeg', 0.82));
  };
  img.onerror = () => { $('#pmError').textContent = 'This image could not be opened.'; };
  img.src = URL.createObjectURL(file);
});
$('#photoRemove').addEventListener('click', () => setPhoto(''));

form.addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('save_product', Object.fromEntries(new FormData(form)));
    $('#productModal').classList.add('hidden');
    toast('Product saved – it is on the shelves now');
    loaders[document.querySelector('[data-tab].active').dataset.tab]();
  } catch (err) { $('#pmError').textContent = err.message; }
});

// ---------- stock ----------
async function loadStock() {
  products = await api('products');
  const row = p => `<tr>
    <td>${thumb(p)}${esc(fullName(p))}</td><td>${esc(p.category)}</td>
    <td><div class="stock-cell"><b style="color:${p.stock < 10 ? '#dc2626' : 'inherit'}">${p.stock}</b>
      <div class="bar"><div style="width:${Math.min(100, p.stock)}%;background:${p.stock < 10 ? '#dc2626' : p.stock < 25 ? '#eab308' : '#16a34a'}"></div></div></div></td>
    <td><button class="btn small-add" data-stock="${p.id}">🚚 Add stock</button>
        <button class="icon-btn" data-moves="${p.id}">📜 History</button></td></tr>`;
  const head = '<tr><th>Product</th><th>Category</th><th>Stock</th><th></th></tr>';
  const low = products.filter(p => p.stock < 10).sort((a, b) => a.stock - b.stock);
  $('#lowTable').innerHTML = low.length ? head + low.map(row).join('') : '<tr><td style="padding:16px;color:#16a34a">✅ Everything is well stocked.</td></tr>';
  $('#stockTable').innerHTML = head + [...products].sort((a, b) => a.stock - b.stock).map(row).join('');
  loadMoves();
}

async function loadMoves(p = null) {
  const rows = await api('stock_history' + (p ? '&id=' + p.id : ''));
  $('#moveTitle').textContent = p ? `Stock history – ${fullName(p)}` : 'Stock history (last 100 moves)';
  const icon = { new: '🆕 New', restock: '🚚 Restock', sale: '🛒 Sale', adjust: '✏️ Fix' };
  $('#moveTable').innerHTML = rows.length ? '<tr><th>Date</th><th>Product</th><th>Type</th><th>Change</th><th>Stock after</th><th>Note</th><th>By</th></tr>' +
    rows.map(r => `<tr><td>${r.created_at}</td><td>${esc(r.name)}</td><td>${icon[r.reason]}</td>
      <td style="color:${r.change_qty < 0 ? '#dc2626' : '#16a34a'};font-weight:700">${r.change_qty > 0 ? '+' : ''}${r.change_qty}</td>
      <td>${r.stock_after}</td><td>${esc(r.note)}${r.order_id ? ' (order #' + r.order_id + ')' : ''}</td><td>${esc(r.username || 'customer')}</td></tr>`).join('')
    : '<tr><td style="padding:16px;color:#64748b">No moves yet.</td></tr>';
  if (p) $('#moveTable').scrollIntoView({ behavior: 'smooth' });
}
$('#moveAll').addEventListener('click', () => loadMoves());

const stockForm = $('#stockForm');
function openStockForm(p) {
  stockForm.reset();
  stockForm.elements.id.value = p.id;
  $('#stockWho').textContent = `${fullName(p)} – ${p.stock} in stock now`;
  $('#stockError').textContent = '';
  $('#stockModal').classList.remove('hidden');
}
stockForm.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { stockForm.elements.qty.value = b.dataset.q; }));
stockForm.addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('restock', Object.fromEntries(new FormData(stockForm)));
    $('#stockModal').classList.add('hidden');
    toast('Stock updated – the shelves will show it');
    const open = document.querySelector('[data-tab].active').dataset.tab;
    loaders[open]();
  } catch (err) { $('#stockError').textContent = err.message; }
});

// ---------- orders ----------
async function loadOrders() {
  const orders = await api('orders');
  const f = $('#orderFilter').value;
  const list = orders.filter(o => !f || o.status === f);
  $('#orderList').innerHTML = list.length ? list.map(o => `
    <div class="order st-${o.status}">
      <div class="order-top">
        <div><b>#${o.id}</b> · ${esc(o.customer_name)} · <b>${money(o.total)}</b>
          <span class="pill ${o.status}">${o.status}</span></div>
        <select data-order="${o.id}" data-pay="${o.payment_method}" data-due="${(+o.total + +(o.wallet_topup || 0)).toFixed(2)}" data-cash="${o.cash_given ?? ''}">
          ${[['pending', 'Placed'], ['paid', 'Paid'], ['packed', '📦 Packed'], ['on_the_way', '🛵 Driver took it'], ['delivered', '✅ Delivered'], ['cancelled', 'Cancelled']]
              .map(([s, l]) => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div class="meta">📞 ${esc(o.phone)} · 📍 ${esc(o.address)} · ${o.created_at}</div>
      ${+o.wallet_topup ? `<div class="meta">💳 Customer asked to add <b>${money(o.wallet_topup)}</b> to the J&amp;A card – collect <b>${money(+o.total + +o.wallet_topup)}</b> in total</div>` : ''}
      <div class="meta">${o.payment_method === 'cod' ? '💵 Cash on delivery' + (o.cash_given ? ` · gives ${money(o.cash_given)}, change ${money(o.change_to_wallet)} → wallet` : '')
        : o.payment_method === 'wallet' ? '👛 Paid with the J&A wallet'
        : `📱 Whish Money from ${esc(o.whish_phone)} · ref <b>${esc(o.whish_ref)}</b>`}
        ${o.card_number ? ` · ⭐ Card <b>${esc(o.card_number)}</b>: +${o.points_earned} pts${+o.points_used ? `, used ${o.points_used} pts (-${money(o.points_discount)})` : ''}` : ''}</div>
      <ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} – ${money(i.unit_price)}${+i.on_sale ? ' <span class="pill sale">sale</span>' : ''}${+i.returned_qty ? ` <span class="pill">${i.returned_qty} returned</span>` : ''}</li>`).join('')}</ul>
    </div>`).join('') : '<div class="panel">No orders yet.</div>';
}
$('#orderFilter').addEventListener('change', loadOrders);

// ---------- reviews + problem reports ----------
async function loadMessages() {
  const { reports, reviews } = await api('messages');
  const open = reports.filter(r => r.status === 'new').length;
  $('#newReports').textContent = open; $('#newReports').classList.toggle('hidden', !open);
  $('#reportList').innerHTML = reports.length ? reports.map(r => `
    <div class="order" style="${r.status === 'done' ? 'opacity:.6' : ''}">
      <div class="order-top"><div><b>#${r.id}</b> · ${esc(r.topic)} · ${esc(r.name || 'Guest')}${r.contact ? ' · ' + esc(r.contact) : ''}${r.card_number ? ` · ⭐ ${esc(r.card_number)}` : ''}
        <span class="pill ${r.status === 'new' ? 'pending' : 'delivered'}">${r.status}</span></div>
        <button class="btn" data-report="${r.id}">${r.status === 'new' ? 'Mark done' : 'Reopen'}</button></div>
      <p style="margin-top:6px">${esc(r.message)}</p><div class="meta">${r.created_at}</div>
    </div>`).join('') : '<p class="small">No reports. 🎉</p>';
  $('#reviewList').innerHTML = reviews.length ? reviews.map(r => `
    <div class="order">
      <div class="order-top"><div><b style="color:#f5891f">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> · ${esc(r.full_name || '?')} · order #${r.order_id}</div>
        <button class="btn danger" data-delreview="${r.id}">Delete</button></div>
      <p style="margin-top:6px">${esc(r.comment)}</p><div class="meta">${r.created_at}</div>
    </div>`).join('') : '<p class="small">No reviews yet.</p>';
}
$('#tab-messages').addEventListener('click', async e => {
  const rep = e.target.closest('[data-report]'), del = e.target.closest('[data-delreview]');
  if (rep) { await api('report_done', { id: +rep.dataset.report }); loadMessages(); }
  if (del && confirm('Delete this review?')) { await api('delete_review', { id: +del.dataset.delreview }); toast('Review deleted'); loadMessages(); }
});
$('#orderList').addEventListener('change', async e => {
  const id = e.target.dataset.order;
  if (!id) return;
  const sel = e.target, body = { id, status: sel.value };
  // cash on delivery: the driver tells how much cash the customer gave, the change goes to the customer's wallet
  if (sel.value === 'delivered' && sel.dataset.pay === 'cod' && !sel.dataset.cash) {
    const v = prompt(`Cash received from the customer? (due $${sel.dataset.due})\nThe change goes to the customer's J&A wallet. Leave empty if they gave the exact amount.`, sel.dataset.due);
    if (v === null) { loadOrders(); return; }
    body.cash_received = v.trim() === '' ? sel.dataset.due : v.trim();
  }
  try { await api('order_status', body); toast('Order updated'); } catch (err) { toast(err.message); }
  loadOrders();
});

// ---------- security: PIN + login history ----------
async function loadLogins() {
  const rows = await api('logins');
  $('#loginTable').innerHTML = rows.length ? '<tr><th>Date</th><th>Method</th><th>Result</th><th>Computer</th></tr>' + rows.map(r => `
    <tr><td>${r.created_at}</td><td>${r.method === 'face' ? '😀 Face ID' : '🔢 PIN'}</td>
      <td>${+r.success ? '<span class="pill ok">Opened</span>' : '<span class="pill sale">Refused</span>'}</td><td>${esc(r.ip)}</td></tr>`).join('')
    : '<tr><td style="padding:16px;color:#64748b">No logins yet.</td></tr>';
}
$('#pinForm').addEventListener('submit', async e => {
  e.preventDefault();
  const a = e.target.pin.value, b = e.target.pin2.value;
  if (a !== b) { toast('The two PINs are not the same'); return; }
  try { await api('change_pin', { pin: a }); e.target.reset(); toast('PIN changed ✅'); }
  catch (err) { toast(err.message); }
});

// ---------- card levels (auto upgrade) ----------
async function loadTiers() {
  const { tiers, upgrades } = await api('tiers');
  $('#tierTable').innerHTML = '<tr><th>Level</th><th>Points needed (lifetime)</th><th>Points per $ ×</th><th>Upgrade gift</th><th>Colour</th><th>Cards</th></tr>' +
    tiers.map(t => `<tr data-tier="${t.id}">
      <td><span class="pill" style="background:${t.color};color:#fff">${esc(t.name)}</span></td>
      <td><input type="number" name="min_lifetime_pts" value="${t.min_lifetime_pts}" min="0" ${+t.id === 1 ? 'disabled' : ''} class="cell-in"></td>
      <td><input type="number" name="multiplier" value="${(+t.multiplier).toFixed(2)}" step="0.25" min="1" class="cell-in"></td>
      <td><input type="number" name="upgrade_bonus" value="${t.upgrade_bonus}" min="0" class="cell-in"> pts</td>
      <td><input type="color" name="color" value="${t.color}" class="cell-color"></td>
      <td>${t.members}</td></tr>`).join('');
  $('#upgradeList').innerHTML = upgrades.length ? upgrades.map(u => `
    <div class="fp-row"><span>🎉 <b>${esc(u.full_name)}</b> <small style="font-family:monospace">${esc(u.card_number)}</small>
      ${esc(u.from_tier)} ➜ <b style="color:${u.color}">${esc(u.to_tier)}</b> ${+u.bonus_points ? `· +${u.bonus_points} gift pts` : ''}</span>
      <small style="color:#64748b">${u.created_at}${u.order_id ? ' · order #' + u.order_id : ''}</small></div>`).join('')
    : '<p class="small">No upgrades yet. When a card reaches the points of a higher level it is upgraded automatically.</p>';
}
$('#saveTiers').addEventListener('click', async () => {
  const tiers = [...document.querySelectorAll('[data-tier]')].map(tr => {
    const v = n => tr.querySelector(`[name=${n}]`).value;
    return { id: +tr.dataset.tier, min_lifetime_pts: v('min_lifetime_pts'), multiplier: v('multiplier'), upgrade_bonus: v('upgrade_bonus'), color: v('color') };
  });
  try { await api('save_tiers', { tiers }); toast('Levels saved – cards were upgraded automatically'); loadTiers(); loadCustomers(); }
  catch (err) { toast(err.message); }
});

// ---------- EDIT STORE: map of the shelves ----------
// shelf positions in metres (same as in the 3D store): x -20..20, z -16 (back) .. 16 (entrance)
const SLOT_GEO = {
  L: [-19.85, -19.25, -12, 6],
  A1W: [-12.6, -12, -9, 5], A1E: [-12, -11.4, -9, 5],
  A2W: [-5.6, -5, -9, 5],   A2E: [-5, -4.4, -9, 5],
  A3W: [1.4, 2, -9, 5],     A3E: [2, 2.6, -9, 5],
  A4W: [8.4, 9, -9, 5],     A4E: [9, 9.6, -9, 5],
  R: [19.25, 19.85, -7.5, 8],
  A5W: [13.9, 14.5, -5, 5], A5E: [14.5, 15.1, -5, 5],
};
const PX = 16;                          // pixels per metre on the map
const mx = x => (x + 20) * PX, mz = z => (z + 16) * PX;
let layout = { slots: [], sections: [] }, selectedSlot = null;

function mapRect(x1, x2, z1, z2, cls, html = '', extra = '') {
  const w = Math.max(18, (x2 - x1) * PX);
  const left = mx((x1 + x2) / 2) - w / 2;
  return `<div class="m-${cls}" style="left:${left}px;top:${mz(z1)}px;width:${w}px;height:${(z2 - z1) * PX}px;${extra}">${html}</div>`;
}

async function loadStore() {
  [layout, products] = await Promise.all([api('layout'), api('products')]);
  drawMap();
  drawSections();
  drawSlotPanel();
}

function drawMap() {
  const secById = Object.fromEntries(layout.sections.map(s => [s.id, s]));
  let html = '';
  // fixed things
  html += mapRect(-12.05, -7.95, 9.45, 10.55, 'fixed', 'Cashier');
  html += mapRect(-17.55, -13.45, 9.45, 10.55, 'fixed', 'Cashier 2');
  html += mapRect(11.3, 19.2, -15.85, -15.25, 'sale', 'Sale corner');
  html += mapRect(19.25, 19.85, -15.1, -9.6, 'sale', '');
  html += mapRect(-15.65, -14.35, -16.2, -15.6, 'door', '🔒');
  html += `<div class="m-entrance" style="left:${mx(-2)}px;width:${4 * PX}px;top:${mz(16) - 10}px">Entrance</div>`;
  // shelves you can change
  for (const s of layout.slots) {
    const g = SLOT_GEO[s.slot];
    if (!g) continue;
    const sec = secById[s.section_id];
    const free = s.slot.startsWith('A5') && !sec;
    const cls = 'slot' + (s.slot === selectedSlot ? ' sel' : '') + (sec ? '' : ' empty') + (free ? ' free' : '');
    const label = sec ? esc(sec.name) : (free ? '＋ free spot' : 'empty');
    html += mapRect(g[0], g[1], g[2], g[3], cls, `<span>${label}</span>`, sec ? `background:${sec.sign_color}` : '')
      .replace('<div ', `<div data-slot="${s.slot}" title="${esc(s.label)}" `);
  }
  $('#storeMap').innerHTML = html;
  const homeless = layout.sections.filter(s => +s.products > 0 && +s.shelves === 0);
  $('#mapWarn').innerHTML = homeless.length
    ? `⚠️ Not on any shelf: <b>${homeless.map(s => esc(s.name)).join(', ')}</b> – the store puts them on the emptiest shelf. Click a shelf to place them.` : '';
}

$('#storeMap').addEventListener('click', e => {
  const el = e.target.closest('[data-slot]');
  if (!el) return;
  selectedSlot = el.dataset.slot;
  drawMap();
  drawSlotPanel();
});

function drawSlotPanel() {
  const box = $('#slotPanel');
  const s = layout.slots.find(x => x.slot === selectedSlot);
  if (!s) { box.innerHTML = '<p class="small">👈 Click a shelf on the map to change what is on it.</p>'; return; }
  const sec = layout.sections.find(x => x.id == s.section_id);
  const items = sec ? products.filter(p => p.category === sec.name) : [];
  const options = layout.sections.map(x => `<option value="${x.id}" ${x.id == s.section_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  box.innerHTML = `
    <h2>${esc(s.label)}</h2>
    <label>Section on this shelf
      <select id="slotSection"><option value="">— Empty —</option>${options}</select></label>
    ${s.slot.startsWith('A5') ? '<p class="small">Putting a section here builds a <b>new shelf</b> in the free spot of the store.</p>' : ''}
    ${sec ? `<h3 style="margin-top:14px">Products in ${esc(sec.name)} (${items.length})</h3>
      <div class="slot-products">${items.map(p => `
        <div class="sp-row">
          <span class="dot" style="background:${p.color}"></span>
          <span class="sp-name">${esc(fullName(p))}<small>${money(p.final_price)} · ${p.stock} in stock</small></span>
          <select data-move="${p.id}" title="Move to another section">
            ${layout.sections.map(x => `<option value="${x.id}" ${x.id == sec.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
          </select>
          <button class="icon-btn" data-edit="${p.id}" title="Replace / edit this product">✏️</button>
        </div>`).join('') || '<p class="small">No products yet.</p>'}</div>
      <button class="btn full" id="addHere" style="margin-top:10px">+ Add a new product to ${esc(sec.name)}</button>` : ''}`;
  $('#slotSection').addEventListener('change', async e => {
    await api('assign_slot', { slot: s.slot, section_id: e.target.value || null });
    toast('Shelf updated – reload the store to see it');
    loadStore();
  });
  $('#addHere')?.addEventListener('click', () => { openProductForm(); $('#productForm').elements.category.value = sec.name; });
}

$('#slotPanel').addEventListener('change', async e => {
  const id = e.target.dataset.move;
  if (!id) return;
  await api('move_product', { id, section_id: e.target.value });
  toast('Product moved');
  loadStore();
});

function drawSections() {
  $('#sectionTable').innerHTML = '<tr><th>Section</th><th>Sign colour</th><th>Products</th><th>Shelves</th><th></th></tr>' +
    layout.sections.map(s => `<tr data-sec="${s.id}">
      <td><input class="cell-in wide" name="name" value="${esc(s.name)}"></td>
      <td><input type="color" class="cell-color" name="sign_color" value="${s.sign_color}"></td>
      <td>${s.products}</td><td>${s.shelves}</td>
      <td><button class="icon-btn" data-secsave>💾 Save</button><button class="icon-btn" data-secdel>🗑️</button></td></tr>`).join('');
}
$('#sectionTable').addEventListener('click', async e => {
  const tr = e.target.closest('[data-sec]');
  if (!tr) return;
  try {
    if (e.target.closest('[data-secsave]')) {
      await api('save_section', { id: tr.dataset.sec, name: tr.querySelector('[name=name]').value, sign_color: tr.querySelector('[name=sign_color]').value });
      toast('Section saved'); loadStore();
    }
    if (e.target.closest('[data-secdel]')) {
      if (!confirm('Delete this section? It must have no products.')) return;
      await api('delete_section', { id: tr.dataset.sec });
      toast('Section deleted'); loadStore();
    }
  } catch (err) { toast(err.message); }
});
$('#newSection').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('save_section', { name: e.target.name.value, sign_color: e.target.sign_color.value });
    e.target.reset(); toast('New section added – it was put on a free shelf'); loadStore();
  } catch (err) { toast(err.message); }
});


$('#logoutBtn').addEventListener('click', async () => { await logout(); location.href = 'store.html'; });

// start: only logged-in staff see the panel
async function start() {
  let info;
  try { info = await api('info'); } catch { showDenied(); return; }
  window.SALE_RULES = info.sale_rules;
  $('#adminName').textContent = info.name;
  $('#saleRules').innerHTML = Object.entries(info.sale_rules)
    .map(([days, pct]) => `<div><b>${pct}% off</b><span>≤ ${days} days left</span></div>`).join('');
  $('#pointsInfo').innerHTML = `Customers earn <b>${info.points_per_dollar} points per $1</b> (Gold ×1.5, Platinum ×2). ` +
    `<b>${info.points_per_dollar_off} points = $1</b> off. New cards get ${info.welcome_points} points.`;
  $('#panel').classList.remove('hidden');
  const h = new Date().getHours();
  $('#appHello').textContent = `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}, ${info.name} 👋`;
  $('#appToday').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  loadStats();
}
start();
