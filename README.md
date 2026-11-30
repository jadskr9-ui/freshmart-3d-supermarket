# FreshMart 3D – Virtual Supermarket

A 3D walk-in supermarket made with **HTML, CSS, JavaScript (Three.js), PHP and MySQL**.

## ▶ Play it online: **https://jadskr9-ui.github.io/freshmart-3d-supermarket/**
Opens directly in Chrome or Edge on a computer – nothing to install.
- Staff door PIN in the online demo: **1234**
- The online demo runs without a server: `js/demo-api.js` answers the same API calls as the PHP files and keeps the data in the browser. The full version with PHP + MySQL runs on XAMPP (see *Setup* below).

## Features
- **Automatic opening door animation** – when the page loads, the doors slide open by themselves (with a ding-dong) and you walk inside pushing your cart. One click locks the mouse.
- **Shopping cart with your hands** – the cart appears as soon as you add your first product: you push it with your hands on the handle and **every product you take appears inside**. It disappears again after you pay, and is never shown in admin mode.
- **First-person shopping** – mouse to look, **WASD** to walk, **Shift** to run, **Space** to jump. **Esc** frees the mouse.
- **Take or inspect products** – **left-click** = add to cart, **right-click** (or F) = take it in your hand and turn it: price, sale, expiry with a freshness bar, stock, storage tip, card points, barcode.
- **Realistic cashier** – press **E** at the cashier: you park the cart, the products go one by one onto the moving belt and line up, the cashier **talks with words above the head** (no sound), picks up each product, scans it (**beep!** – sometimes it needs a second try), drops it in the bag, then the **receipt prints** out of the register.
- **Loyalty card & points** – type your name + phone and your card is **found automatically**. Earn points, use 100 points = $1 off.
- **Automatic card upgrade** – Silver → Gold (2,000 lifetime points) → Platinum (6,000). When an order reaches the next level the card is upgraded by itself, the customer gets **gift points** (Gold +100, Platinum +250) and a 🎉 celebration. The admin can change the levels.
- **Payment** – **Cash on delivery** or **Whish Money**.
- **Sale corner (automatic)** – products close to expiry move by themselves to the Sale Corner: 0–2 days → 50% off · 3–4 days → 35% · 5–7 days → 20%. Expired products are hidden.
- **Staff door: Face ID first** – press **E** at *STAFF ONLY*: the camera starts by itself and recognises the admin's face. A small **"Enter with PIN"** button at the bottom opens a PIN pad as backup.
- **Admin cannot buy** – while logged in as admin you see an *ADMIN MODE* badge; taking products and paying are blocked (also on the server). *Esc → Log out & shop* to buy again.
- **Admin panel**
  - **Edit store** – map of the store from above: click a shelf to choose its section, move products to another section, replace / add products, create **new sections** with their own sign colour. Putting a section on the dashed **free spot** builds a **new shelf** in the 3D store.
  - Dashboard, products, **stock** (restock + history), sale corner, orders, customers & cards (points history, bonus points, **card levels + upgrade history**), Face ID, **PIN change** and **door login history**.

## Database (11 tables)
| Table | What it stores |
|---|---|
| `products` | name, section (category), price, stock, expiry date, colour, package shape |
| `sections` | store sections (Dairy, Drinks, …), sign colour, and the shelves they stand on (`'A1W,A1E'`) |
| `stock_movements` | every stock change: new, restock, sale, manual fix |
| `orders` | customer, address, payment (COD / Whish), subtotal, points used / earned, total, status |
| `order_items` | every product line of an order |
| `customers` | loyalty cards: card number, points, lifetime points, total spent, level |
| `loyalty_tiers` | Silver / Gold / Platinum: points needed, multiplier, upgrade gift |
| `points_transactions` | every point earned, spent, bonus, and automatic upgrade ("Upgraded Silver → Gold") |
| `admins` | admin account (PIN stored hashed) |
| `admin_faces` | Face ID data (128 numbers per face, not a photo) |
| `admin_logins` | every Face ID / PIN try at the staff door (also limits wrong PINs) |

Sample cards: **FM-1000-0001** (Silver), **FM-1000-0002** (Gold), **FM-1000-0003** (Platinum).

## Controls
| Key | Action |
|---|---|
| W A S D / arrows | Walk (push the cart) |
| Shift | Run |
| Space | Jump |
| Mouse | Look |
| Left-click | Add product to cart |
| Right-click / F | Inspect product |
| E | Cashier / staff door |
| Esc | Free the mouse (pause, log out) |

## Setup (XAMPP)
1. Copy the `supermarket` folder to `C:\xampp\htdocs\`.
2. Start **Apache** and **MySQL** in the XAMPP Control Panel.
3. In `http://localhost/phpmyadmin` → **Import** → `database/supermarket.sql` → **Go** (only the first time – importing again resets everything).
4. Open **`http://localhost/supermarket/`** in Chrome or Edge.

An older database is upgraded automatically the first time the new version runs (nothing is deleted).

## Staff door
- **Face ID** starts by itself. First time: tap **Enter with PIN** at the bottom, enter the staff PIN (**1234** on a new install), then add your face in *Admin panel → Face ID & security* and change the PIN there.
- The PIN can be changed in *Face ID & security*. After 5 wrong PINs the door waits 5 minutes.
- Camera only works on `http://localhost` or `https://`. Face ID needs internet the first time (≈6 MB).
- School-project Face ID: a clear photo of the admin could fool it (phones use a 3D depth camera).

## Files
```
supermarket/
├─ index.html             3D store page
├─ admin.php              admin panel (only after Face ID / PIN)
├─ css/style.css, admin.css
├─ js/shop.js             3D store: doors, cart + hands, shelves, inspect, cashier, staff door
├─ js/faceid.js           Face ID with the webcam (face-api.js) + PIN login helpers
├─ js/admin.js            admin panel (Edit store map, stock, levels, …)
├─ api/products.php       products, sale prices, store layout
├─ api/order.php          place an order (prices, points, upgrades checked on the server)
├─ api/loyalty.php        find / create loyalty cards
├─ api/auth.php           Face ID and PIN login
├─ api/admin.php          admin actions
├─ includes/config.php    settings (sale rules, points, PIN, shelves)
├─ includes/migrate.php   automatic database upgrade + shelf helpers
├─ includes/loyalty.php   points, levels and automatic upgrades
└─ database/supermarket.sql
```
