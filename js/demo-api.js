/*
 * DEMO MODE (GitHub Pages)
 * GitHub Pages cannot run PHP or MySQL. When the site is opened there, this file
 * answers the api/*.php requests itself, with the same rules as the PHP code,
 * and keeps the data in the browser (localStorage).
 * On XAMPP (localhost) this file does nothing: the real PHP + MySQL are used.
 */
(function () {
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) sessionStorage.setItem('fm_demo', '1');
  const DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:' || sessionStorage.getItem('fm_demo') === '1';
  if (!DEMO) return;
  window.FM_DEMO = true;

  // ---------- settings (same as includes/config.php) ----------
  const SALE_RULES = { 2: 50, 4: 35, 7: 20 };
  const POINTS_PER_DOLLAR = 10, POINTS_PER_DOLLAR_OFF = 100, WELCOME_POINTS = 50;
  const FACE_MATCH_DISTANCE = 0.5, DEFAULT_PIN = '1234', PIN_MAX_TRIES = 5;
  const SHELF_SLOTS = {
    L: 'Left wall', A1W: 'Aisle 1 – left side', A1E: 'Aisle 1 – right side', A2W: 'Aisle 2 – left side',
    A2E: 'Aisle 2 – right side', A3W: 'Aisle 3 – left side', A3E: 'Aisle 3 – right side',
    A4W: 'Aisle 4 – left side', A4E: 'Aisle 4 – right side', R: 'Right wall',
    A5W: 'Free spot – new shelf (left side)', A5E: 'Free spot – new shelf (right side)',
  };
  const KEY = 'fm3d_demo_db_v1';
  const STORE_NAME = 'J&A Supermarket';
  const RETURN_DAYS = 14, TOPUP_MAX = 500, LOGIN_MAX_FAIL = 5;
  const SECURITY_QUESTIONS = {
    first_school: 'What was the name of your first school?', pet: 'What was the name of your first pet?',
    city_born: 'In which city were you born?', best_friend: 'What is the name of your childhood best friend?',
    mother_name: "What is your mother's first name?",
  };

  // ---------- small helpers ----------
  const pad = n => String(n).padStart(2, '0');
  const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const dayPlus = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const r2 = v => Math.round(v * 100) / 100;
  class ApiError extends Error { constructor(msg, code, field) { super(msg); this.code = code; this.field = field; } }
  const fail = (msg, code = 422, field) => { throw new ApiError(msg, code, field); };
  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fm3d:' + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---------- the brands sold in the store ----------
  const CATALOG = [
    ['Fresh Milk 1L', 'Dairy', 'bottle', 2, [['Candia', 1.50, 30, '#ffffff'], ['Taanayel', 1.45, 25, '#f0fdf4'], ['Almarai', 1.60, 20, '#ffffff']], null],
    ['Laban 500g', 'Dairy', 'box', 5, [['Taanayel', 1.20, 25, '#f0fdf4'], ['Dairy Khoury', 1.25, 20, '#ffffff']], null],
    ['Cheddar Cheese', 'Dairy', 'box', 40, [['Kraft', 4.75, 20, '#1d4ed8'], ['President', 4.95, 18, '#1e3a8a']], null],
    ['Greek Yogurt', 'Dairy', 'can', 1, [['Taanayel', 2.10, 25, '#f0fdf4'], ['Almarai', 2.25, 20, '#ffffff']], null],
    ['Butter 200g', 'Dairy', 'box', 60, [['President', 3.25, 18, '#1e3a8a'], ['Lurpak', 3.90, 15, '#e5e7eb']], null],
    ['Orange Juice 1L', 'Drinks', 'bottle', 6, [['Maccaw', 2.50, 30, '#f97316'], ['Tropicana', 2.90, 25, '#fb923c'], ['Almarai', 2.40, 25, '#fdba74']], 'Orange Juice'],
    ['Cola 330ml', 'Drinks', 'can', 200, [['Pepsi', 0.90, 60, '#1e40af'], ['Coca-Cola', 0.95, 60, '#dc2626']], 'Cola Can'],
    ['Mineral Water 1.5L', 'Drinks', 'bottle', 365, [['Tannourine', 0.60, 60, '#e0f2fe'], ['Sannine', 0.55, 60, '#dcfce7'], ['Aquafina', 0.65, 50, '#dbeafe']], null],
    ['Iced Tea 500ml', 'Drinks', 'bottle', 90, [['Lipton', 1.40, 35, '#facc15'], ['Nestea', 1.35, 30, '#fde68a']], 'Iced Tea'],
    ['Energy Drink 250ml', 'Drinks', 'can', 150, [['Red Bull', 2.20, 35, '#cbd5e1'], ['Monster', 2.40, 30, '#111827'], ['XXL', 1.50, 30, '#0f172a']], 'Energy Drink'],
    ['Potato Chips', 'Snacks', 'bag', 80, [['Lay\'s', 1.75, 40, '#facc15'], ['Master', 1.25, 40, '#ea580c']], null],
    ['Chocolate Bar', 'Snacks', 'box', 120, [['Cadbury', 1.25, 40, '#4c1d95'], ['Milka', 1.35, 35, '#a78bfa'], ['Galaxy', 1.20, 35, '#4a2511']], null],
    ['Cookies', 'Snacks', 'box', 4, [['Oreo', 2.30, 30, '#1d4ed8'], ['Gandour', 1.90, 30, '#dc2626']], null],
    ['Popcorn', 'Snacks', 'bag', 100, [['Pop Secret', 1.90, 25, '#1e40af'], ['Act II', 1.80, 25, '#dc2626']], null],
    ['Pretzels', 'Snacks', 'bag', 70, [['Snyder\'s', 1.60, 25, '#1e3a8a'], ['Master', 1.30, 25, '#ea580c']], null],
    ['Pasta 500g', 'Pantry', 'box', 300, [['Barilla', 1.30, 40, '#1e40af'], ['Panzani', 1.20, 35, '#facc15']], null],
    ['Rice 1kg', 'Pantry', 'bag', 400, [['Ben\'s Original', 2.80, 30, '#ea580c'], ['Sunwhite', 2.50, 30, '#ffffff']], null],
    ['Olive Oil 750ml', 'Pantry', 'bottle', 500, [['Al Wadi Al Akhdar', 8.50, 20, '#14532d'], ['Zejd', 9.90, 15, '#fefce8'], ['Bertolli', 9.20, 15, '#166534']], 'Olive Oil'],
    ['Tomato Paste', 'Pantry', 'can', 7, [['Cortas', 1.10, 35, '#b91c1c'], ['Al Wadi Al Akhdar', 1.05, 30, '#14532d']], 'Tomato Sauce'],
    ['Tuna Can', 'Pantry', 'can', 600, [['Al Alali', 2.40, 40, '#b91c1c'], ['Rio Mare', 2.90, 35, '#1e40af']], null],
    ['Sliced Bread', 'Bakery', 'bag', 3, [['Wooden Bakery', 1.80, 25, '#7c2d12'], ['Moulin d\'Or', 1.60, 20, '#1e3a8a']], null],
    ['Croissants x4', 'Bakery', 'box', 2, [['Wooden Bakery', 3.20, 15, '#7c2d12'], ['7 Days', 2.50, 20, '#ef4444']], null],
    ['Kaak', 'Bakery', 'bag', 12, [['Abou Arab', 1.00, 20, '#c2410c'], ['Wooden Bakery', 1.25, 15, '#7c2d12']], null],
    ['Dish Soap', 'Household', 'bottle', null, [['Fairy', 2.90, 30, '#16a34a'], ['Pril', 2.60, 25, '#84cc16']], null],
    ['Paper Towels', 'Household', 'bag', null, [['Fine', 3.60, 25, '#0ea5e9'], ['Bounty', 4.20, 20, '#ffffff']], null],
    ['Laundry Powder', 'Household', 'box', null, [['Ariel', 7.90, 15, '#15803d'], ['Persil', 7.50, 15, '#dc2626'], ['Tide', 6.90, 15, '#f97316']], null],
    ['Shampoo', 'Household', 'bottle', null, [['Head & Shoulders', 4.20, 20, '#1d4ed8'], ['Pantene', 4.50, 20, '#fef3c7'], ['Garnier', 3.90, 20, '#16a34a']], null],
    ['Toothpaste', 'Household', 'box', null, [['Colgate', 2.10, 30, '#dc2626'], ['Signal', 1.90, 30, '#ffffff'], ['Sensodyne', 3.40, 20, '#1e40af']], null],
  ];
  // [name, category, shape, days, brands, old name] -> one product row per brand
  const brandDays = (d, i) => d === null || i === 0 ? d : d <= 14 ? d + 12 : d + 30;
  const catalogRows = () => CATALOG.flatMap(([name, category, shape, days, brands]) => brands.map(([brand, price, stock, color], i) => {
    const d = brandDays(days, i);
    return { name, brand, category, price, stock, expiry_date: d === null ? null : dayPlus(d), color, shape, image: null };
  }));

  // ---------- the "database" ----------
  function seed() {
    const t = now();
    const db = {
      seq: {},
      products: catalogRows().map((p, i) => ({ id: i + 1, ...p, created_at: t })),
      sections: [
        ['Dairy', '#0284c7', 'L'], ['Drinks', '#ea580c', 'A1E,A1W'], ['Snacks', '#ca8a04', 'A2E,A2W'],
        ['Pantry', '#65a30d', 'A3E,A3W'], ['Bakery', '#b45309', 'A4W'], ['Household', '#7c3aed', 'A4E,R'],
      ].map((s, i) => ({ id: i + 1, name: s[0], sign_color: s[1], shelves: s[2], created_at: t })),
      loyalty_tiers: [
        { id: 1, name: 'Silver', min_lifetime_pts: 0, multiplier: 1, color: '#94a3b8', upgrade_bonus: 0 },
        { id: 2, name: 'Gold', min_lifetime_pts: 2000, multiplier: 1.5, color: '#eab308', upgrade_bonus: 100 },
        { id: 3, name: 'Platinum', min_lifetime_pts: 6000, multiplier: 2, color: '#6366f1', upgrade_bonus: 250 },
      ],
      customers: [
        [1, 'FM-1000-0001', 'Demo Customer', '+961 71 000 001', 'Beirut, Hamra', 850, 1400, 140, 1],
        [2, 'FM-1000-0002', 'Gold Member', '+961 71 000 002', 'Jounieh', 2300, 3100, 260, 2],
        [3, 'FM-1000-0003', 'VIP Platinum', '+961 71 000 003', 'Tripoli', 5200, 7400, 520, 3],
      ].map(c => ({ id: c[0], card_number: c[1], full_name: c[2], phone: c[3], address: c[4], points: c[5], lifetime_points: c[6], total_spent: c[7], tier_id: c[8], created_at: t })),
      points_transactions: [],
      orders: [], order_items: [], stock_movements: [],
      admins: [{ id: 1, username: 'admin', pin_hash: null }],
      admin_faces: [], admin_logins: [],
    };
    let pid = 0;
    for (const [cid, list] of [[1, [['welcome', 50, 'Welcome gift'], ['earn', 1350, 'Past purchases'], ['redeem', -550, 'Used at checkout']]],
                                [2, [['welcome', 50, 'Welcome gift'], ['earn', 3050, 'Past purchases'], ['redeem', -800, 'Used at checkout']]],
                                [3, [['welcome', 50, 'Welcome gift'], ['earn', 7350, 'Past purchases'], ['redeem', -2200, 'Used at checkout']]]]) {
      for (const [type, points, note] of list) db.points_transactions.push({ id: ++pid, customer_id: cid, order_id: null, type, points, note, created_at: t });
    }
    db.products.forEach((p, i) => db.stock_movements.push({ id: i + 1, product_id: p.id, change_qty: p.stock, stock_after: p.stock, reason: 'new', note: 'Opening stock', order_id: null, admin_id: null, created_at: t }));
    for (const k of Object.keys(db)) if (Array.isArray(db[k])) db.seq[k] = db[k].reduce((m, r) => Math.max(m, r.id || 0), 0);
    return db;
  }

  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  if (!db) db = seed();
  else if (db.products.length && !db.products.some(p => 'brand' in p)) {
    // older demo data: give every product its first brand and add the other brands
    const t = now();
    for (const [name, category, shape, days, brands, old] of CATALOG) {
      const mine = db.products.find(p => (p.name === name || p.name === old) && !('brand' in p));
      brands.forEach(([brand, price, stock, color], i) => {
        if (i === 0 && mine) { Object.assign(mine, { name, brand, image: null }); return; }
        const d = brandDays(days, i);
        const row = { id: ++db.seq.products, name, brand, category, price, stock, expiry_date: d === null ? null : dayPlus(d), color, shape, image: null, created_at: t };
        db.products.push(row);
        db.stock_movements?.push({ id: ++db.seq.stock_movements, product_id: row.id, change_qty: stock, stock_after: stock, reason: 'new', note: 'New brand', order_id: null, admin_id: null, created_at: t });
      });
    }
    db.products.forEach(p => { if (!('brand' in p)) { p.brand = ''; p.image = null; } });
    localStorage.setItem(KEY, JSON.stringify(db));
  }
  for (const t of ['wallet_transactions', 'reviews', 'reports', 'order_status_log']) { db[t] ||= []; db.seq[t] ||= 0; }
  if (!db.order_status_log.length) db.orders.forEach(o => insert('order_status_log', { order_id: o.id, status: 'placed', created_at: o.created_at }));
  db.customers.forEach(c => { if (c.wallet_balance === undefined) c.wallet_balance = 0; });
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const insert = (table, row) => { row.id = ++db.seq[table]; db[table].push(row); return row; };
  const byId = (table, id) => db[table].find(r => r.id === +id);
  const session = {
    get id() { return +sessionStorage.getItem('fm_admin') || 0; },
    set id(v) { v ? sessionStorage.setItem('fm_admin', v) : sessionStorage.removeItem('fm_admin'); },
  };
  const isAdmin = () => !!session.id;
  // the logged-in customer (kept in this browser, like the PHP session cookie)
  const customer = {
    get id() { return +localStorage.getItem('fm_customer') || 0; },
    set id(v) { v ? localStorage.setItem('fm_customer', v) : localStorage.removeItem('fm_customer'); },
  };
  const requireAdmin = () => { if (!isAdmin()) fail('Admin access only', 401); };

  // ---------- same rules as the PHP code ----------
  function daysLeft(exp) {
    if (!exp) return null;
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const [y, m, d] = exp.split('-').map(Number);
    return Math.round((new Date(y, m - 1, d) - t) / 86400000);
  }
  function salePercent(days) {
    if (days === null || days < 0) return 0;
    for (const [max, pct] of Object.entries(SALE_RULES)) if (days <= +max) return pct;
    return 0;
  }
  function decorate(p) {
    const days = daysLeft(p.expiry_date), pct = salePercent(days);
    return { ...p, price: +p.price, stock: +p.stock, days_left: days, expired: days !== null && days < 0,
             on_sale: pct > 0, discount: pct, final_price: r2(p.price * (100 - pct) / 100) };
  }
  const tierOf = c => byId('loyalty_tiers', c.tier_id);
  function cardInfo(id) {
    const c = byId('customers', id);
    if (!c) return null;
    const t = tierOf(c);
    const next = [...db.loyalty_tiers].sort((a, b) => a.min_lifetime_pts - b.min_lifetime_pts).find(x => x.min_lifetime_pts > c.lifetime_points);
    return { id: c.id, card_number: c.card_number, full_name: c.full_name, phone: c.phone, address: c.address,
             points: c.points, lifetime_points: c.lifetime_points, total_spent: c.total_spent, tier: t.name, tier_color: t.color,
             multiplier: +t.multiplier, points_value: Math.floor(c.points / POINTS_PER_DOLLAR_OFF),
             next_tier: next ? next.name : null, next_tier_in: next ? next.min_lifetime_pts - c.lifetime_points : 0, created_at: c.created_at };
  }
  const digits = s => String(s || '').replace(/\D/g, '');
  const samePhone = (a, b) => { a = digits(a); b = digits(b); return a.length >= 6 && b.length >= 6 && a.slice(-8) === b.slice(-8); };
  const needCustomer = () => { const id = customer.id; if (!id || !byId('customers', id)) throw new ApiError('Please log in first.', 401); return id; };
  function newCardNumber() {
    let num; do { num = `JA-${1000 + Math.floor(Math.random() * 9000)}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`; } while (db.customers.some(c => c.card_number === num));
    return num;
  }
  function profileOf(id) {
    const c = byId('customers', id);
    return { ...cardInfo(id), phone2: c.phone2 || null, email: c.email || null, area: c.area || null, street: c.street || null,
             building: c.building || null, lat: c.lat ?? null, lng: c.lng ?? null, wallet: r2(c.wallet_balance || 0),
             orders: db.orders.filter(o => o.customer_id === id && o.status !== 'cancelled').length };
  }
  // AUTOMATIC ORDER TRACKING (same minutes as includes/account.php)
  const AUTO_TRACK = { packed: 2, on_the_way: 5, delivered: 15 };
  const RANK = { pending: 0, paid: 0, packed: 1, on_the_way: 2, delivered: 3 };
  const plusMin = (s, m) => { const d = new Date(Date.parse(s.replace(' ', 'T')) + m * 60000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  function autoTrack(cid = null) {
    for (const o of db.orders) {
      if (!(o.status in RANK) || o.status === 'delivered' || (cid && o.customer_id !== cid)) continue;
      const age = (Date.now() - Date.parse(o.created_at.replace(' ', 'T'))) / 60000;
      let target = null;
      for (const [step, min] of Object.entries(AUTO_TRACK)) if (age >= min) target = step;
      if (!target || RANK[target] <= RANK[o.status]) continue;
      for (const [step, min] of Object.entries(AUTO_TRACK)) {
        if (RANK[step] <= RANK[o.status] || RANK[step] > RANK[target]) continue;
        if (!db.order_status_log.some(l => l.order_id === o.id && l.status === step)) insert('order_status_log', { order_id: o.id, status: step, created_at: plusMin(o.created_at, min) });
      }
      o.status = target;
    }
  }
  function walletMove(cid, amount, type, note, orderId = null) {
    const c = byId('customers', cid), after = r2((c.wallet_balance || 0) + r2(amount));
    if (after < -0.001) fail('Not enough money in your wallet.', 409);
    c.wallet_balance = after;
    insert('wallet_transactions', { customer_id: cid, type, amount: r2(amount), balance_after: after, note, order_id: orderId, created_at: now() });
    return after;
  }
  function findCard(q) {
    q = String(q || '').trim();
    if (!q) return null;
    const c = db.customers.find(c => c.card_number === q.toUpperCase() || c.phone.replace(/ /g, '') === q.replace(/ /g, ''));
    return c ? cardInfo(c.id) : null;
  }
  function updateTier(cid, orderId = null) {
    const c = byId('customers', cid);
    const cur = tierOf(c);
    const nw = [...db.loyalty_tiers].sort((a, b) => b.min_lifetime_pts - a.min_lifetime_pts).find(t => t.min_lifetime_pts <= c.lifetime_points);
    if (!nw || nw.id === cur.id) return null;
    c.tier_id = nw.id;
    if (nw.min_lifetime_pts < cur.min_lifetime_pts) return null;
    const bonus = +nw.upgrade_bonus;
    insert('points_transactions', { customer_id: cid, order_id: orderId, type: 'upgrade', points: bonus, note: `Upgraded ${cur.name} → ${nw.name}`, created_at: now() });
    c.points += bonus;
    return { from: cur.name, to: nw.name, bonus, color: nw.color };
  }
  function addPoints(cid, points, type, note, orderId = null) {
    const c = byId('customers', cid);
    if (!c) return null;
    insert('points_transactions', { customer_id: cid, order_id: orderId, type, points, note, created_at: now() });
    c.points = Math.max(0, c.points + points);
    if (['earn', 'bonus', 'welcome'].includes(type) && points > 0) c.lifetime_points += points;
    return updateTier(cid, orderId);
  }
  function logStock(pid, change, reason, note = null, orderId = null) {
    const p = byId('products', pid);
    insert('stock_movements', { product_id: pid, change_qty: change, stock_after: p.stock, reason, note, order_id: orderId, admin_id: session.id || null, created_at: now() });
  }
  function shelfMap() {
    const m = {};
    for (const s of db.sections) for (const k of s.shelves.split(',').filter(Boolean)) m[k] = s.id;
    return m;
  }
  function setShelf(slot, sectionId) {
    for (const s of db.sections) {
      const keys = s.shelves.split(',').filter(k => k && k !== slot);
      if (s.id === sectionId) keys.push(slot);
      s.shelves = keys.sort().join(',');
    }
  }
  function ensureSection(name, color) {
    let s = db.sections.find(x => x.name === name);
    if (!s) s = insert('sections', { name, sign_color: color || '#0f766e', shelves: '', created_at: now() });
    const map = shelfMap();
    if (!Object.values(map).includes(s.id)) {
      const free = Object.keys(SHELF_SLOTS).filter(k => !map[k]).sort((a, b) => (a.startsWith('A5') - b.startsWith('A5')) || a.localeCompare(b));
      if (free.length) setShelf(free[0], s.id);
    }
    return s.id;
  }
  const recentFails = method => {
    const limit = Date.now() - 5 * 60000;
    return db.admin_logins.filter(l => l.method === method && !l.success && Date.parse(l.created_at.replace(' ', 'T')) > limit).length;
  };
  const logLogin = (adminId, method, ok) => insert('admin_logins', { admin_id: adminId, method, success: ok ? 1 : 0, ip: 'this browser', created_at: now() });
  const faceDistance = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
  const readDescriptor = d => (Array.isArray(d) && d.length === 128) ? d.map(Number) : fail('No face data received');

  // ---------- the API (same actions as the PHP files) ----------
  const API = {
    async products() {
      const layout = [];
      for (const s of db.sections) for (const slot of s.shelves.split(',').filter(Boolean)) layout.push({ slot, section: s.name, color: s.sign_color });
      return {
        store: STORE_NAME, currency: '$', whish: '+961 70 123 456', is_admin: isAdmin(), layout,
        colors: Object.fromEntries(db.sections.map(s => [s.name, s.sign_color])),
        products: db.products.map(decorate).filter(p => !p.expired && p.stock > 0).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
      };
    },

    async order(_, b) {
      if (isAdmin()) fail('Staff are logged in as admin and cannot buy. Log out first.', 403);
      const customerId = needCustomer();                 // only logged-in customers can buy
      const name = (b.name || '').trim(), phone = (b.phone || '').trim(), address = (b.address || '').trim();
      if (!name || !phone || !address) fail('Please fill name, phone and address.');
      if (!['cod', 'whish', 'wallet'].includes(b.payment)) fail('Choose a payment method.');
      if (!Array.isArray(b.items) || !b.items.length) fail('Your cart is empty.');
      if (b.payment === 'whish' && (!(b.whish_phone || '').trim() || !(b.whish_ref || '').trim())) fail('Enter your Whish number and the transfer reference.');
      const lines = []; let subtotal = 0;
      for (const it of b.items) {
        const row = byId('products', it.id), qty = +it.qty;
        if (!row || qty <= 0) fail('A product in your cart no longer exists.', 409);
        const p = decorate(row);
        if (p.expired) fail(`${p.name} is expired and was removed.`, 409);
        if (p.stock < qty) fail(`Only ${p.stock} left of ${p.name}.`, 409);
        lines.push([p, qty]); subtotal += p.final_price * qty;
      }
      subtotal = r2(subtotal);
      let used = 0, disc = 0, earned = 0, upgrade = null;
      const card = cardInfo(customerId);                   // your account IS your J&A card
      {
        if (b.use_points) { const dollars = Math.min(Math.floor(card.points / POINTS_PER_DOLLAR_OFF), Math.floor(subtotal)); used = dollars * POINTS_PER_DOLLAR_OFF; disc = dollars; }
      }
      const total = r2(subtotal - disc);
      earned = Math.floor(total * POINTS_PER_DOLLAR * card.multiplier);
      // "please add $20 to my card" at the cashier, paid with the order
      const walletAdd = r2(+b.wallet_add || 0);
      if (walletAdd < 0 || walletAdd > TOPUP_MAX) fail(`You can add $0 to $${TOPUP_MAX} to your card.`);
      if (walletAdd > 0 && b.payment === 'wallet') fail('Pay in cash or with Whish to add money to your card.');
      const toPay = r2(total + walletAdd);
      // cash on delivery: the change goes to the wallet ($100 for $99 -> $1)
      let cash = b.payment === 'cod' && b.cash_given !== undefined && b.cash_given !== null && b.cash_given !== '' ? r2(+b.cash_given) : null, change = 0;
      if (cash !== null) {
        if (!(cash >= toPay)) fail(`The cash you give must be at least $${toPay.toFixed(2)}.`, 409);
        if (cash > toPay + 500) fail('That is too much cash for this order.', 409);
        change = r2(cash - toPay);
      }
      if (b.payment === 'wallet' && (byId('customers', customerId).wallet_balance || 0) < total - 0.001) fail('Not enough money in your wallet.', 409);
      const o = insert('orders', { customer_id: card.id, cash_given: cash, change_to_wallet: change, wallet_topup: walletAdd, customer_name: name, phone, address, payment_method: b.payment,
        whish_phone: b.payment === 'whish' ? b.whish_phone : null, whish_ref: b.payment === 'whish' ? b.whish_ref : null,
        subtotal, points_used: used, points_discount: disc, points_earned: earned, total, status: b.payment === 'wallet' ? 'paid' : 'pending', created_at: now() });
      insert('order_status_log', { order_id: o.id, status: 'placed', created_at: now() });
      let wallet = null;
      if (b.payment === 'wallet') wallet = walletMove(customerId, -total, 'payment', `Paid order #${o.id}`, o.id);
      if (walletAdd > 0) wallet = walletMove(customerId, walletAdd, 'topup', `Added at the cashier with order #${o.id}`, o.id);
      if (change > 0) wallet = walletMove(customerId, change, 'change', `Change from order #${o.id} (gave $${cash.toFixed(2)})`, o.id);
      for (const [p, qty] of lines) {
        insert('order_items', { order_id: o.id, product_id: p.id, name: `${p.brand || ''} ${p.name}`.trim(), qty, unit_price: p.final_price, on_sale: p.on_sale ? 1 : 0 });
        byId('products', p.id).stock -= qty;
        logStock(p.id, -qty, 'sale', `Sold to ${name}`, o.id);
      }
      {
        if (used) addPoints(card.id, -used, 'redeem', `Used on order #${o.id}`, o.id);
        if (earned) upgrade = addPoints(card.id, earned, 'earn', `Order #${o.id}`, o.id);
        byId('customers', card.id).total_spent = r2(byId('customers', card.id).total_spent + total);
      }
      return { ok: true, order_id: o.id, payment: b.payment, subtotal, points_used: used, points_discount: disc, points_earned: earned, total,
               card: cardInfo(card.id), upgrade, change, wallet_add: walletAdd, to_pay: toPay, wallet: wallet ?? profileOf(customerId).wallet };
    },

    // ---------------- customer accounts (same rules as api/account.php) ----------------
    async account(a, b) {
      const s = (k, max = 255) => String(b[k] ?? '').trim().slice(0, max);
      const checkPassword = (p, p2) => {
        if (String(p || '').length < 6) fail('The password needs at least 6 characters.', 422, 'password');
        if (p !== p2) fail('The two passwords are not the same.', 422, 'password2');
      };
      const fails = key => (JSON.parse(sessionStorage.getItem(key) || '[]')).filter(t => t > Date.now() - 300000);
      const addFail = key => sessionStorage.setItem(key, JSON.stringify([...fails(key), Date.now()]));
      switch (a) {
        case 'status': { const id = customer.id && byId('customers', customer.id) ? customer.id : 0;
          return { logged_in: !!id, user: id ? profileOf(id) : null, is_admin: isAdmin(), store: STORE_NAME, questions: SECURITY_QUESTIONS }; }
        case 'signup': {
          const name = s('name', 100), phone = s('phone', 30), phone2 = s('phone2', 30), email = s('email', 120);
          const area = s('area', 80), street = s('street', 120), building = s('building', 80), q = s('question', 40), answer = s('answer', 100).toLowerCase();
          if (name.length < 2) fail('Enter your full name.', 422, 'name');
          if (digits(phone).length < 7) fail('Enter a valid phone number.', 422, 'phone');
          if (phone2 && digits(phone2).length < 7) fail('The other number is not valid.', 422, 'phone2');
          if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('The email is not valid.', 422, 'email');
          if (!area || !street || !building) fail('Enter your area, street and building.', 422, 'area');
          checkPassword(b.password, b.password2);
          if (!SECURITY_QUESTIONS[q] || answer.length < 2) fail('Choose a security question and write the answer.', 422, 'answer');
          const old = db.customers.find(c => samePhone(c.phone, phone));
          if (old && old.password_hash) { const e = new ApiError('This number is already in use. Log in?', 409, 'phone'); e.code2 = 'phone_taken'; throw e; }
          const fields = { full_name: name, phone, phone2: phone2 || null, email: email || null, area, street, building,
            lat: isFinite(+b.lat) && b.lat !== null && b.lat !== '' ? +(+b.lat).toFixed(6) : null,
            lng: isFinite(+b.lng) && b.lng !== null && b.lng !== '' ? +(+b.lng).toFixed(6) : null,
            password_hash: await sha('pw:' + b.password), security_question: q, security_answer_hash: await sha('ans:' + answer),
            address: `Bldg ${building}, ${street}, ${area}` };
          let id;
          if (old) { Object.assign(old, fields); id = old.id; }
          else {
            const c = insert('customers', { card_number: newCardNumber(), ...fields, points: 0, lifetime_points: 0, total_spent: 0, tier_id: 1, wallet_balance: 0, created_at: now() });
            addPoints(c.id, WELCOME_POINTS, 'welcome', 'Welcome gift'); id = c.id;
          }
          return { ok: true, claimed: !!old, phone };         // you log in yourself afterwards
        }
        case 'phone_check': { const c = digits(b.phone).length >= 7 ? db.customers.find(c => samePhone(c.phone, b.phone)) : null;
          return { taken: !!(c && c.password_hash) }; }
        case 'login': {
          if (fails('fm_login_fails').length >= LOGIN_MAX_FAIL) fail('Too many wrong tries. Wait 5 minutes and try again.', 429);
          const who = s('login', 100), pass = String(b.password || '');
          if (!who || !pass) fail('Enter your name or phone and your password.');
          const norm = x => x.toLowerCase().replace(/\s+/g, ' ').trim(), h = await sha('pw:' + pass);
          const ok = db.customers.filter(c => c.password_hash && (norm(c.full_name) === norm(who) || samePhone(c.phone, who)) && c.password_hash === h);
          if (ok.length !== 1) { addFail('fm_login_fails'); fail(ok.length > 1 ? 'More than one account has this name. Log in with your phone number.' : 'Wrong name/phone or password.', 401); }
          sessionStorage.removeItem('fm_login_fails');
          customer.id = ok[0].id;
          return { ok: true, user: profileOf(ok[0].id) };
        }
        case 'logout': customer.id = 0; return { ok: true };
        case 'forgot_question': { const c = db.customers.find(c => samePhone(c.phone, s('phone', 30)));
          if (!c || !c.password_hash || !c.security_question) fail('No account with this phone number.', 404);
          return { question: c.security_question }; }
        case 'forgot_reset': {
          if (fails('fm_reset_fails').length >= LOGIN_MAX_FAIL) fail('Too many wrong answers. Wait 5 minutes and try again.', 429);
          const c = db.customers.find(c => samePhone(c.phone, s('phone', 30)));
          if (!c || !c.password_hash) fail('No account with this phone number.', 404);
          if (await sha('ans:' + s('answer', 100).toLowerCase()) !== c.security_answer_hash) { addFail('fm_reset_fails'); fail('The answer is not correct.', 401, 'answer'); }
          checkPassword(b.password, b.password2);
          c.password_hash = await sha('pw:' + b.password);
          sessionStorage.removeItem('fm_reset_fails');
          customer.id = c.id;
          return { ok: true, user: profileOf(c.id) };
        }
        case 'orders': { const id = needCustomer();
          autoTrack(id);
          const orders = db.orders.filter(o => o.customer_id === id).sort((x, y) => y.id - x.id).slice(0, 50).map(o => ({ ...o,
            items: db.order_items.filter(i => i.order_id === o.id).map(i => ({ id: i.id, name: i.name, qty: i.qty, returned_qty: i.returned_qty || 0, unit_price: i.unit_price, on_sale: i.on_sale })),
            can_return: o.status !== 'cancelled' && Date.parse(o.created_at.replace(' ', 'T')) > Date.now() - RETURN_DAYS * 86400000,
            reviewed: db.reviews.some(r => r.order_id === o.id),
            tracking: Object.fromEntries([...db.order_status_log].filter(l => l.order_id === o.id).reverse().map(l => [l.status, l.created_at])) }));
          return { orders, return_days: RETURN_DAYS, auto_track: AUTO_TRACK }; }
        case 'return_items': { const id = needCustomer();
          const o = db.orders.find(o => o.id === +b.order_id && o.customer_id === id);
          if (!o) fail('Order not found.', 409);
          if (o.status === 'cancelled') fail('This order was cancelled.', 409);
          if (Date.parse(o.created_at.replace(' ', 'T')) < Date.now() - RETURN_DAYS * 86400000) fail(`Returns are only possible ${RETURN_DAYS} days after the order.`, 409);
          const share = o.subtotal > 0 ? o.total / o.subtotal : 1;
          const plan = [];
          for (const it of b.items || []) {
            const qty = +it.qty | 0; if (qty <= 0) continue;
            const line = db.order_items.find(i => i.id === +it.id && i.order_id === o.id);
            if (!line) fail('Item not found in this order.', 409);
            const left = line.qty - (line.returned_qty || 0);
            if (qty > left) fail(`You can return at most ${left} × ${line.name}.`, 409);
            plan.push([line, qty]);
          }
          if (!plan.length) fail('Choose what you want to return.', 409);
          let refund = 0, count = 0;
          for (const [line, qty] of plan) {
            line.returned_qty = (line.returned_qty || 0) + qty;
            const p = byId('products', line.product_id);
            if (p) { p.stock += qty; logStock(p.id, qty, 'return', `Returned from order #${o.id}`, o.id); }
            refund += line.unit_price * qty * share; count += qty;
          }
          refund = r2(refund);
          const wallet = walletMove(id, refund, 'refund', `Returned ${count} item${count > 1 ? 's' : ''} from order #${o.id}`, o.id);
          return { ok: true, refund, wallet }; }
        case 'wallet': { const id = needCustomer();
          return { balance: profileOf(id).wallet, history: db.wallet_transactions.filter(w => w.customer_id === id).sort((x, y) => y.id - x.id).slice(0, 100) }; }
        case 'reviews': {
          const rows = [...db.reviews].sort((x, y) => y.id - x.id).slice(0, 30).map(r => {
            const parts = ((byId('customers', r.customer_id) || {}).full_name || 'Customer').trim().split(/\s+/);
            return { rating: r.rating, comment: r.comment, created_at: r.created_at, name: parts[0] + (parts[1] ? ` ${parts[1][0]}.` : '') };
          });
          const n = db.reviews.length;
          return { reviews: rows, average: n ? Math.round(db.reviews.reduce((t, r) => t + r.rating, 0) / n * 10) / 10 : null, count: n }; }
        case 'review_add': { const id = needCustomer();
          const o = db.orders.find(o => o.id === +b.order_id && o.customer_id === id && o.status !== 'cancelled');
          if (!o) fail('You can only review an order you bought.', 403);
          if (db.reviews.some(r => r.order_id === o.id)) fail('You already reviewed this order.', 409);
          const rating = +b.rating | 0, comment = s('comment', 1000);
          if (rating < 1 || rating > 5) fail('Choose 1 to 5 stars.', 422, 'rating');
          if (comment.length < 3) fail('Write a few words.', 422, 'comment');
          insert('reviews', { customer_id: id, order_id: o.id, rating, comment, created_at: now() });
          return { ok: true }; }
        case 'report': {
          const msg = s('message', 2000);
          if (msg.length < 5) fail('Describe the problem in a few words.', 422, 'message');
          const id = customer.id && byId('customers', customer.id) ? customer.id : null;
          const p = id ? byId('customers', id) : null;
          insert('reports', { customer_id: id, name: s('name', 100) || p?.full_name || null, contact: s('contact', 120) || p?.phone || null,
                              topic: s('topic', 40) || 'other', message: msg, status: 'new', created_at: now() });
          return { ok: true }; }
      }
      fail('Unknown action', 400);
    },

    async loyalty(a, b) {
      if (a === 'rules') return { points_per_dollar: POINTS_PER_DOLLAR, points_per_dollar_off: POINTS_PER_DOLLAR_OFF, welcome_points: WELCOME_POINTS, tiers: db.loyalty_tiers };
      if (a === 'lookup') return findCard(b.query) || fail('No card found with that number or phone.', 404);
      if (a === 'auto') {
        const name = (b.name || '').trim(), ph = digits(b.phone);
        if (name.length < 2 || ph.length < 6) return { found: false };
        const norm = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
        const c = db.customers.find(c => { const p = digits(c.phone); return (p === ph || p.slice(-8) === ph.slice(-8)) && norm(c.full_name) === norm(name); });
        return c ? { found: true, card: cardInfo(c.id) } : { found: false };
      }
      if (a === 'create') {
        const name = (b.name || '').trim(), phone = (b.phone || '').trim();
        if (!name || !phone) fail('Name and phone are needed for a card.');
        if (findCard(phone)) fail('This phone already has a card. Search for it instead.', 409);
        const c = insert('customers', { card_number: newCardNumber(), full_name: name, phone, address: (b.address || '').trim() || null, points: 0, lifetime_points: 0, total_spent: 0, tier_id: 1, created_at: now() });
        addPoints(c.id, WELCOME_POINTS, 'welcome', 'Welcome gift');
        return cardInfo(c.id);
      }
      fail('Unknown action', 400);
    },

    async auth(a, b) {
      if (!db.admins[0].pin_hash) db.admins[0].pin_hash = await sha(DEFAULT_PIN);
      if (a === 'status') return { logged_in: isAdmin(), name: isAdmin() ? 'admin' : null, has_face: db.admin_faces.length > 0 };
      if (a === 'pin_login') {
        if (recentFails('pin') >= PIN_MAX_TRIES) fail('Too many wrong PINs. Wait 5 minutes.', 429);
        const admin = db.admins[0];
        if (admin.pin_hash === await sha(digits(b.pin))) { logLogin(admin.id, 'pin', true); session.id = admin.id; return { ok: true }; }
        logLogin(null, 'pin', false);
        fail(`Wrong PIN. ${PIN_MAX_TRIES - recentFails('pin')} tries left.`, 401);
      }
      if (a === 'register_face') {
        requireAdmin();
        insert('admin_faces', { admin_id: session.id, descriptor: readDescriptor(b.descriptor), label: (b.label || 'Face').slice(0, 100), created_at: now(), last_used: null });
        return { ok: true };
      }
      if (a === 'face_login') {
        if (recentFails('face') >= 10) fail('Too many tries. Wait 5 minutes or use the PIN.', 429);
        const d = readDescriptor(b.descriptor);
        if (!db.admin_faces.length) fail('No face registered', 404);
        let best = null, bestD = Infinity;
        for (const f of db.admin_faces) { const x = faceDistance(d, f.descriptor); if (x < bestD) { bestD = x; best = f; } }
        if (bestD > FACE_MATCH_DISTANCE) { logLogin(null, 'face', false); fail('Face not recognised', 401); }
        best.last_used = now(); logLogin(best.admin_id, 'face', true); session.id = best.admin_id;
        return { ok: true, distance: r2(bestD) };
      }
      if (a === 'logout') { session.id = 0; return { ok: true }; }
      fail('Unknown action', 400);
    },

    async admin(a, b, q) {
      requireAdmin();
      const P = () => db.products.map(decorate);
      switch (a) {
        case 'info': return { name: 'admin', sale_rules: SALE_RULES, points_per_dollar: POINTS_PER_DOLLAR, points_per_dollar_off: POINTS_PER_DOLLAR_OFF, welcome_points: WELCOME_POINTS };
        case 'stats': {
          const rows = P(), sold = {};
          for (const i of db.order_items) sold[i.name] = (sold[i.name] || 0) + i.qty;
          return {
            products: rows.length, on_sale: rows.filter(p => p.on_sale).length, expired: rows.filter(p => p.expired).length,
            low_stock: rows.filter(p => p.stock < 10).length, orders: db.orders.length, pending: db.orders.filter(o => o.status === 'pending').length,
            revenue: r2(db.orders.filter(o => ['paid', 'delivered'].includes(o.status)).reduce((s, o) => s + o.total, 0)),
            today_orders: db.orders.filter(o => o.created_at.slice(0, 10) === now().slice(0, 10)).length,
            members: db.customers.length, points_out: db.customers.reduce((s, c) => s + c.points, 0),
            tiers: [...db.loyalty_tiers].sort((x, y) => x.min_lifetime_pts - y.min_lifetime_pts).map(t => ({ name: t.name, color: t.color, members: db.customers.filter(c => c.tier_id === t.id).length })),
            top_products: Object.entries(sold).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([name, s]) => ({ name, sold: s })),
          };
        }
        case 'customers': return db.customers.map(({ password_hash, security_answer_hash, ...c }) => ({ ...c, has_account: !!password_hash, tier: tierOf(c).name, tier_color: tierOf(c).color, orders: db.orders.filter(o => o.customer_id === c.id).length }))
          .sort((x, y) => y.lifetime_points - x.lifetime_points);
        case 'customer_history': return db.points_transactions.filter(t => t.customer_id === +q.get('id')).sort((x, y) => y.id - x.id);
        case 'bonus_points': {
          const pts = parseInt(b.points, 10) || 0;
          if (!pts) fail('Enter a number of points');
          return { ok: true, upgrade: addPoints(+b.id, pts, 'bonus', (b.note || '').trim() || 'Bonus from admin') };
        }
        case 'delete_customer': db.customers = db.customers.filter(c => c.id !== +b.id); db.points_transactions = db.points_transactions.filter(t => t.customer_id !== +b.id);
          db.orders.forEach(o => { if (o.customer_id === +b.id) o.customer_id = null; }); return { ok: true };
        case 'tiers': {
          const colors = Object.fromEntries(db.loyalty_tiers.map(t => [t.name, t.color]));
          return {
            tiers: [...db.loyalty_tiers].sort((x, y) => x.min_lifetime_pts - y.min_lifetime_pts).map(t => ({ ...t, members: db.customers.filter(c => c.tier_id === t.id).length })),
            upgrades: db.points_transactions.filter(t => t.type === 'upgrade').sort((x, y) => y.id - x.id).slice(0, 50).map(t => {
              const c = byId('customers', t.customer_id) || {}, m = /(\S+) → (\S+)/.exec(t.note) || [];
              return { created_at: t.created_at, bonus_points: t.points, order_id: t.order_id, full_name: c.full_name, card_number: c.card_number, from_tier: m[1] || '?', to_tier: m[2] || '?', color: colors[m[2]] || '#64748b' };
            }),
          };
        }
        case 'save_tiers':
          for (const t of b.tiers || []) {
            const row = byId('loyalty_tiers', t.id); if (!row) continue;
            row.min_lifetime_pts = row.id === 1 ? 0 : Math.max(0, parseInt(t.min_lifetime_pts, 10) || 0);
            row.multiplier = Math.max(1, Math.min(9.99, parseFloat(t.multiplier) || 1));
            row.upgrade_bonus = Math.max(0, parseInt(t.upgrade_bonus, 10) || 0);
            if (/^#[0-9a-f]{6}$/i.test(t.color)) row.color = t.color;
          }
          db.customers.forEach(c => updateTier(c.id));
          return { ok: true };
        case 'layout': {
          const map = shelfMap();
          return {
            slots: Object.entries(SHELF_SLOTS).map(([slot, label]) => ({ slot, label, section_id: map[slot] ?? null })),
            sections: [...db.sections].sort((x, y) => x.name.localeCompare(y.name)).map(s => ({ ...s,
              products: db.products.filter(p => p.category === s.name).length, shelves: s.shelves ? s.shelves.split(',').length : 0 })),
          };
        }
        case 'assign_slot': if (!SHELF_SLOTS[b.slot]) fail('Unknown shelf'); setShelf(b.slot, b.section_id ? +b.section_id : null); return { ok: true };
        case 'save_section': {
          const name = (b.name || '').trim(), color = /^#[0-9a-f]{6}$/i.test(b.sign_color) ? b.sign_color : '#0f766e';
          if (!name || name.length > 50) fail('Give the section a name (max 50 letters).');
          if (b.id) {
            const s = byId('sections', b.id);
            if (db.sections.some(x => x.name === name && x.id !== s.id)) fail('A section with that name already exists.', 409);
            db.products.forEach(p => { if (p.category === s.name) p.category = name; });
            s.name = name; s.sign_color = color;
          } else {
            if (db.sections.some(x => x.name === name)) fail('A section with that name already exists.', 409);
            ensureSection(name, color);
          }
          return { ok: true };
        }
        case 'delete_section': {
          const s = byId('sections', b.id);
          if (s && db.products.some(p => p.category === s.name)) fail('Move its products to another section first.', 409);
          db.sections = db.sections.filter(x => x.id !== +b.id); return { ok: true };
        }
        case 'move_product': {
          const s = byId('sections', b.section_id); if (!s) fail('Unknown section');
          byId('products', b.id).category = s.name; return { ok: true };
        }
        case 'products': return P().sort((x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name));
        case 'save_product': {
          const name = (b.name || '').trim(), cat = (b.category || '').trim(), price = parseFloat(b.price) || 0, stock = parseInt(b.stock, 10) || 0;
          if (!name || !cat || price <= 0) fail('Name, category and a price above 0 are required.');
          if (stock < 0) fail('Stock cannot be negative.');
          const row = { name, category: cat, price, stock, expiry_date: b.expiry_date || null,
                        color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#3b82f6', shape: ['box', 'bottle', 'can', 'bag'].includes(b.shape) ? b.shape : 'box',
                        brand: String(b.brand || '').trim().slice(0, 50), image: null };
          const img = String(b.image || '').trim();
          if (img && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 400000)) fail('The photo must be a JPG/PNG image (it is made smaller automatically).');
          row.image = img || null;
          ensureSection(cat);
          if (b.id) {
            const p = byId('products', b.id), diff = stock - p.stock;
            Object.assign(p, row);
            if (diff) logStock(p.id, diff, 'adjust', 'Changed in product form');
          } else {
            const p = insert('products', { ...row, created_at: now() });
            logStock(p.id, stock, 'new', 'New product');
          }
          return { ok: true };
        }
        case 'restock': {
          const p = byId('products', b.id), qty = parseInt(b.qty, 10) || 0;
          if (!qty) fail('Enter how many to add (or a minus number to remove).');
          if (!p) fail('Product not found', 404);
          if (p.stock + qty < 0) fail(`Only ${p.stock} in stock, cannot remove ${-qty}.`);
          p.stock += qty;
          logStock(p.id, qty, qty > 0 ? 'restock' : 'adjust', (b.note || '').trim() || (qty > 0 ? 'Delivery received' : 'Removed (damaged / lost)'));
          return { ok: true };
        }
        case 'stock_history': {
          const id = +q.get('id') || 0;
          return db.stock_movements.filter(m => !id || m.product_id === id).sort((x, y) => y.id - x.id).slice(0, 100)
            .map(m => ({ ...m, name: (byId('products', m.product_id) || {}).name || '?', username: m.admin_id ? 'admin' : null }));
        }
        case 'delete_product': db.products = db.products.filter(p => p.id !== +b.id); db.stock_movements = db.stock_movements.filter(m => m.product_id !== +b.id); return { ok: true };
        case 'orders': autoTrack(); return [...db.orders].sort((x, y) => y.id - x.id).slice(0, 200).map(o => ({ ...o,
          card_number: o.customer_id ? (byId('customers', o.customer_id) || {}).card_number : null,
          items: db.order_items.filter(i => i.order_id === o.id) }));
        case 'order_status': if (!['pending', 'paid', 'packed', 'on_the_way', 'delivered', 'cancelled'].includes(b.status)) fail('Bad status');
          { const o = byId('orders', b.id); if (!o) fail('Order not found', 404);
            if (b.status === 'cancelled' && o.status !== 'cancelled' && o.payment_method === 'wallet' && o.customer_id) walletMove(o.customer_id, o.total, 'refund', `Order #${o.id} cancelled`, o.id);
            const cash = b.cash_received !== undefined && b.cash_received !== null && b.cash_received !== '' ? r2(+b.cash_received) : null;
            if (b.status === 'delivered' && o.payment_method === 'cod' && cash !== null && o.cash_given == null && o.customer_id) {
              const due = r2(o.total + (o.wallet_topup || 0));
              if (cash < due) fail(`The cash must be at least $${due.toFixed(2)}.`);
              if (cash > due + 500) fail('That is too much cash for this order.');
              o.cash_given = cash; o.change_to_wallet = r2(cash - due);
              if (o.change_to_wallet > 0) walletMove(o.customer_id, o.change_to_wallet, 'change', `Change from order #${o.id} (gave $${cash.toFixed(2)})`, o.id);
            }
            if (b.status !== o.status) insert('order_status_log', { order_id: o.id, status: b.status, created_at: now() });
            o.status = b.status; return { ok: true }; }
        case 'messages': return {
          reports: [...db.reports].sort((x, y) => y.id - x.id).map(r => ({ ...r, card_number: r.customer_id ? (byId('customers', r.customer_id) || {}).card_number : null })),
          reviews: [...db.reviews].sort((x, y) => y.id - x.id).map(r => ({ ...r, full_name: (byId('customers', r.customer_id) || {}).full_name, card_number: (byId('customers', r.customer_id) || {}).card_number })) };
        case 'report_done': { const r = byId('reports', b.id); if (r) r.status = r.status === 'new' ? 'done' : 'new'; return { ok: true }; }
        case 'delete_review': db.reviews = db.reviews.filter(r => r.id !== +b.id); return { ok: true };
        case 'faces': return db.admin_faces.map(f => ({ id: f.id, label: f.label, created_at: f.created_at, last_used: f.last_used }));
        case 'delete_face': db.admin_faces = db.admin_faces.filter(f => f.id !== +b.id); return { ok: true };
        case 'change_pin': if (!/^\d{4,12}$/.test(String(b.pin || ''))) fail('The PIN must be 4 to 12 digits.');
          db.admins[0].pin_hash = await sha(b.pin); return { ok: true };
        case 'logins': return [...db.admin_logins].sort((x, y) => y.id - x.id).slice(0, 30).map(l => ({ ...l, username: l.admin_id ? 'admin' : null }));
      }
      fail('Unknown action', 400);
    },
  };

  // ---------- answer fetch('api/xxx.php?...') from the browser ----------
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const m = /\/api\/(\w+)\.php$/.exec(url.pathname);
    if (!m || !API[m[1]]) return realFetch(input, init);
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { body = {}; }
    let status = 200, data;
    try {
      data = await API[m[1]](url.searchParams.get('action') || '', body || {}, url.searchParams);
      save();
    } catch (e) {
      status = e.code || 500;
      data = { error: e.message || 'Error', ...(e.field ? { field: e.field } : {}), ...(e.code2 ? { code: e.code2 } : {}) };
    }
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  };

  // ---------- phone mode (demo only): touch controls instead of mouse + keyboard ----------
  window.FM_PHONE = localStorage.getItem('fm_phone') === '1';
  // touch controls are only for the 3D store; the admin page must stay a normal scrollable page
  const isAdminPage = /admin\.(html|php)$/.test(location.pathname);
  if (window.FM_PHONE && !isAdminPage) document.documentElement.classList.add('phone');

  // ---------- small "demo" badge: PIN, phone mode, reset ----------
  window.addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('div');
    b.className = 'demo-badge';
    b.innerHTML = '🌐 <span class="db-long">Online demo · data saved in this browser · </span>staff PIN <b>1234</b> · ' +
      `<button type="button" class="db-phone">${window.FM_PHONE ? '🖥 PC mode' : '📱 Phone mode'}</button> ` +
      '<button type="button" class="db-reset">reset</button>';
    b.addEventListener('click', e => e.stopPropagation());
    b.querySelector('.db-phone').addEventListener('click', () => {
      localStorage.setItem('fm_phone', window.FM_PHONE ? '0' : '1');
      location.reload();
    });
    b.querySelector('.db-reset').addEventListener('click', () => {
      if (!confirm('Reset the demo? All orders, cards and changes made in this browser are deleted.')) return;
      localStorage.removeItem(KEY); sessionStorage.removeItem('fm_admin'); location.reload();
    });
    document.body.appendChild(b);
  });
})();
