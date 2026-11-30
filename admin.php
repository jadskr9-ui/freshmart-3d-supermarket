<?php
require __DIR__ . '/includes/config.php';
$ok = false;
try { db(); $ok = is_admin(); } catch (PDOException $e) { $ok = false; }
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin Panel – <?= htmlspecialchars(STORE_NAME) ?></title>
  <link rel="stylesheet" href="css/style.css">
  <link rel="stylesheet" href="css/admin.css">
</head>
<body class="admin">
<?php if (!$ok): ?>
  <div class="denied">
    <div class="denied-card">
      <div style="font-size:64px">🔒</div>
      <h1>Staff only</h1>
      <p>The admin panel opens only through the staff door inside the store, with Face ID (or the staff PIN).</p>
      <a class="btn big" href="index.html">Go to the store</a>
    </div>
  </div>
<?php else: ?>
  <aside class="side">
    <div class="brand">🛒 <?= htmlspecialchars(STORE_NAME) ?><small>Admin panel</small></div>
    <nav>
      <button data-tab="dashboard" class="active">📊 Dashboard</button>
      <button data-tab="store">🏪 Edit store</button>
      <button data-tab="products">📦 Products</button>
      <button data-tab="stock">🚚 Stock</button>
      <button data-tab="sale">🔥 Sale corner</button>
      <button data-tab="orders">🧾 Orders</button>
      <button data-tab="customers">⭐ Customers &amp; cards</button>
      <button data-tab="security">🔐 Face ID &amp; security</button>
    </nav>
    <div class="side-foot">
      <span>Signed in as <b><?= htmlspecialchars($_SESSION['admin_name']) ?></b></span>
      <a href="index.html" class="btn ghost-dark">↩ Back to store</a>
      <button id="logoutBtn" class="btn danger">Log out</button>
    </div>
  </aside>

  <main>
    <!-- Dashboard -->
    <section id="tab-dashboard" class="tab">
      <h1>Dashboard</h1>
      <div class="stats" id="stats"></div>
      <div class="dash-grid">
        <div class="panel"><h2>Card members by level</h2><div id="tierBars"></div></div>
        <div class="panel"><h2>Best sellers</h2><div id="topProducts"></div></div>
      </div>
      <div class="panel">
        <h2>Sale rules (automatic)</h2>
        <p class="small">Every time the store loads, products are checked against their expiry date. Products close to expiry move to the Sale Corner by themselves. Expired products are removed from the shelves.</p>
        <div class="rules">
          <?php foreach (SALE_RULES as $days => $pct): ?>
            <div><b><?= $pct ?>% off</b><span>≤ <?= $days ?> days left</span></div>
          <?php endforeach; ?>
        </div>
      </div>
    </section>

    <!-- Products -->
    <section id="tab-products" class="tab hidden">
      <div class="head">
        <h1>Products</h1>
        <div class="head-tools">
          <input id="search" placeholder="Search…">
          <button class="btn" id="newProduct">+ Add product</button>
        </div>
      </div>
      <div class="panel table-wrap"><table id="productTable"></table></div>
    </section>

    <!-- Edit store -->
    <section id="tab-store" class="tab hidden">
      <h1>Edit store</h1>
      <p class="small" style="margin-bottom:12px">This is the store seen from above. Click a shelf to choose its section, move products to another section, or replace them.
        The dashed <b>free spot</b> builds a brand-new shelf in the store when you put a section on it.</p>
      <div class="store-grid">
        <div class="panel map-panel">
          <div id="storeMap" class="store-map"></div>
          <p id="mapWarn" class="small" style="color:#b45309;margin-top:8px"></p>
        </div>
        <div class="panel" id="slotPanel"></div>
      </div>
      <div class="panel">
        <h2>Sections</h2>
        <div class="table-wrap"><table id="sectionTable"></table></div>
        <form id="newSection" class="inline-form" style="margin-top:14px">
          <input name="name" placeholder="New section name, e.g. Frozen food" required>
          <input type="color" name="sign_color" value="#0ea5e9" style="width:60px;height:42px;padding:2px">
          <button class="btn">+ Add section</button>
        </form>
      </div>
    </section>

    <!-- Stock -->
    <section id="tab-stock" class="tab hidden">
      <h1>Stock</h1>
      <div class="panel">
        <h2>⚠️ Needs restocking (less than 10)</h2>
        <div class="table-wrap"><table id="lowTable"></table></div>
      </div>
      <div class="panel">
        <h2>All products</h2>
        <div class="table-wrap"><table id="stockTable"></table></div>
      </div>
      <div class="panel">
        <div class="head" style="margin-bottom:8px"><h2 style="margin:0" id="moveTitle">Stock history (last 100 moves)</h2>
          <button class="icon-btn" id="moveAll">Show all products</button></div>
        <div class="table-wrap"><table id="moveTable"></table></div>
      </div>
    </section>

    <!-- Sale -->
    <section id="tab-sale" class="tab hidden">
      <h1>Sale corner</h1>
      <p class="small">These products are on sale right now because their expiry date is close. Nothing to do here — it updates itself every day.</p>
      <div class="panel table-wrap"><table id="saleTable"></table></div>
      <h2 style="margin-top:24px">Expired (hidden from the store)</h2>
      <div class="panel table-wrap"><table id="expiredTable"></table></div>
    </section>

    <!-- Orders -->
    <section id="tab-orders" class="tab hidden">
      <div class="head">
        <h1>Orders</h1>
        <select id="orderFilter" style="width:auto">
          <option value="">All</option><option value="pending">Pending</option>
          <option value="paid">Paid</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
        </select>
      </div>
      <div id="orderList"></div>
    </section>

    <!-- Customers -->
    <section id="tab-customers" class="tab hidden">
      <div class="head">
        <h1>Customers &amp; loyalty cards</h1>
        <input id="custSearch" placeholder="Search name, card, phone…" style="width:260px;margin:0">
      </div>
      <p class="small" style="margin-bottom:12px">Customers earn <b><?= POINTS_PER_DOLLAR ?> points per $1</b> (Gold ×1.5, Platinum ×2). <b><?= POINTS_PER_DOLLAR_OFF ?> points = $1</b> off. New cards get <?= WELCOME_POINTS ?> points.</p>
      <div class="panel table-wrap"><table id="custTable"></table></div>
      <div id="custHistory" class="panel hidden"></div>
      <div class="panel">
        <div class="head" style="margin-bottom:8px"><h2 style="margin:0">🏆 Card levels – automatic upgrade</h2>
          <button class="btn" id="saveTiers">Save levels</button></div>
        <p class="small" style="margin-bottom:10px">A card moves up <b>by itself</b> when its lifetime points reach the next level, and gets the upgrade gift.
          Changing the numbers here upgrades every card that already reached a level.</p>
        <div class="table-wrap"><table id="tierTable"></table></div>
        <h3 style="margin:16px 0 6px">Recent upgrades</h3>
        <div id="upgradeList"></div>
      </div>
    </section>

    <!-- Security -->
    <section id="tab-security" class="tab hidden">
      <h1>Face ID &amp; security</h1>
      <div class="panel">
        <h2>😀 Face ID</h2>
        <p class="small">These faces can open the staff door with the webcam.</p>
        <div id="faceList"></div>
        <button class="btn" id="addFace">😀 Register a new face</button>
      </div>
      <div class="panel">
        <h2>🔢 Staff PIN</h2>
        <p class="small">The small "Enter with PIN" button at the staff door. Use it if Face ID does not work (bad light, no camera).</p>
        <form id="pinForm" class="inline-form">
          <input type="password" name="pin" inputmode="numeric" pattern="\d{4,12}" placeholder="New PIN (4-12 digits)" required>
          <input type="password" name="pin2" inputmode="numeric" placeholder="Repeat new PIN" required>
          <button class="btn">Change PIN</button>
        </form>
      </div>
      <div class="panel">
        <h2>📋 Door login history</h2>
        <div class="table-wrap"><table id="loginTable"></table></div>
      </div>
    </section>
  </main>

  <!-- Product form -->
  <div id="productModal" class="overlay hidden">
    <form class="modal" id="productForm">
      <button type="button" class="close" data-close>&times;</button>
      <h2 id="pmTitle">Add product</h2>
      <input type="hidden" name="id">
      <label>Name <input name="name" required></label>
      <label>Category <input name="category" list="catList" required></label>
      <datalist id="catList"></datalist>
      <div class="two">
        <label>Price ($) <input name="price" type="number" step="0.01" min="0.01" required></label>
        <label>Stock <input name="stock" type="number" min="0" required></label>
      </div>
      <div class="two">
        <label>Expiry date <input name="expiry_date" type="date"></label>
        <label>Shape
          <select name="shape"><option value="box">Box</option><option value="bottle">Bottle</option><option value="can">Can</option><option value="bag">Bag</option></select>
        </label>
      </div>
      <label>Package colour <input name="color" type="color" value="#3b82f6" style="height:44px"></label>
      <p class="small" id="salePreview"></p>
      <p class="error" id="pmError"></p>
      <button class="btn full">Save product</button>
    </form>
  </div>
  <!-- Face ID registration -->
  <div id="faceModal" class="overlay hidden">
    <div class="modal scanner-modal">
      <button type="button" class="close" id="faceClose">&times;</button>
      <h2>😀 Register Face ID</h2>
      <div id="faceBox" class="facebox">
        <video id="faceVideo" muted playsinline></video>
        <svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" id="faceRing"/></svg>
      </div>
      <p id="faceMsg">Loading…</p>
    </div>
  </div>

  <!-- Add stock -->
  <div id="stockModal" class="overlay hidden">
    <form class="modal" id="stockForm">
      <button type="button" class="close" data-close>&times;</button>
      <h2>🚚 Add stock</h2>
      <p class="small" id="stockWho"></p>
      <input type="hidden" name="id">
      <label>How many? (minus number = remove damaged/lost items)
        <input name="qty" type="number" required value="20"></label>
      <div class="quick-qty">
        <button type="button" data-q="10">+10</button><button type="button" data-q="24">+24</button>
        <button type="button" data-q="50">+50</button><button type="button" data-q="100">+100</button>
      </div>
      <label>Note <input name="note" placeholder="e.g. Delivery from supplier"></label>
      <p class="error" id="stockError"></p>
      <button class="btn full">Save</button>
    </form>
  </div>

  <!-- Bonus points -->
  <div id="bonusModal" class="overlay hidden">
    <form class="modal" id="bonusForm">
      <button type="button" class="close" data-close>&times;</button>
      <h2>⭐ Give bonus points</h2>
      <p class="small" id="bonusWho"></p>
      <input type="hidden" name="id">
      <label>Points (use a minus sign to remove) <input name="points" type="number" required></label>
      <label>Reason <input name="note" placeholder="e.g. Birthday gift"></label>
      <button class="btn full">Save</button>
    </form>
  </div>
  <div id="toast"></div>

  <script>
    window.SALE_RULES = <?= json_encode(SALE_RULES) ?>;
  </script>
  <script type="module" src="js/admin.js"></script>
<?php endif; ?>
</body>
</html>
