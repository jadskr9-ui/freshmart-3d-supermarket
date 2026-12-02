-- =========================================================
--  3D Supermarket - database
--  Import this file in phpMyAdmin (it creates the database)
-- =========================================================
DROP DATABASE IF EXISTS supermarket3d;
CREATE DATABASE supermarket3d CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE supermarket3d;

CREATE TABLE admins (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  pin_hash      VARCHAR(255) NULL,              -- backup PIN (hashed, never stored as plain text)
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- The admin and its PIN are created automatically by PHP the first time
-- the site runs (see includes/migrate.php and DEFAULT_ADMIN_PIN in config.php).

-- Every try to open the staff door (Face ID or PIN)
CREATE TABLE admin_logins (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  admin_id   INT NULL,
  method     ENUM('face','pin') NOT NULL,
  success    TINYINT(1) NOT NULL,
  ip         VARCHAR(45) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL
);

-- Face ID: 128 numbers that describe the admin's face (made by face-api.js)
CREATE TABLE admin_faces (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  admin_id   INT NOT NULL,
  descriptor TEXT NOT NULL,
  label      VARCHAR(100) DEFAULT 'Face',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_used  DATETIME NULL,
  FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
);

CREATE TABLE products (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100)  NOT NULL,
  brand       VARCHAR(50)   NOT NULL DEFAULT '',   -- Tannourine, Sannine, Aquafina...
  category    VARCHAR(50)   NOT NULL,
  price       DECIMAL(10,2) NOT NULL,
  stock       INT           NOT NULL DEFAULT 0,
  expiry_date DATE          NULL,
  color       VARCHAR(7)    NOT NULL DEFAULT '#3b82f6',
  shape       ENUM('box','bottle','can','bag') NOT NULL DEFAULT 'box',
  image       MEDIUMTEXT    NULL,                  -- product photo (small JPEG, data URL) from the admin panel
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ===== Store layout (admin panel -> Edit store) =====
-- A section is a group of products with a sign (Dairy, Drinks, ...).
-- "shelves" = the shelves it stands on in the 3D store, e.g. 'A1W,A1E'
--   (L = left wall, A1..A4 W/E = aisles, R = right wall, A5W/A5E = free spot)
CREATE TABLE sections (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(50)  NOT NULL UNIQUE,     -- = products.category
  sign_color VARCHAR(7)   NOT NULL DEFAULT '#0f766e',
  shelves    VARCHAR(100) NOT NULL DEFAULT '',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- (sections and shelves are filled automatically by PHP from the product categories)

-- ===== Loyalty card system =====
-- Membership levels: earning gets faster as the customer climbs.
CREATE TABLE loyalty_tiers (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  name              VARCHAR(20)  NOT NULL UNIQUE,
  min_lifetime_pts  INT          NOT NULL,   -- points earned in total to reach this level
  multiplier        DECIMAL(3,2) NOT NULL,   -- x points per $
  color             VARCHAR(7)   NOT NULL,
  upgrade_bonus     INT NOT NULL DEFAULT 0   -- gift points when a card is upgraded to this level
);

-- Every customer gets a FreshMart card.
CREATE TABLE customers (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  card_number     VARCHAR(20)  NOT NULL UNIQUE,
  full_name       VARCHAR(100) NOT NULL,
  phone           VARCHAR(30)  NOT NULL UNIQUE,
  address         VARCHAR(255) NULL,
  points          INT NOT NULL DEFAULT 0,        -- points that can be spent now
  lifetime_points INT NOT NULL DEFAULT 0,        -- all points ever earned (decides the tier)
  total_spent     DECIMAL(10,2) NOT NULL DEFAULT 0,
  tier_id         INT NOT NULL DEFAULT 1,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tier_id) REFERENCES loyalty_tiers(id)
);

CREATE TABLE orders (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  customer_id     INT NULL,                      -- NULL = paid without a card
  customer_name   VARCHAR(100) NOT NULL,
  phone           VARCHAR(30)  NOT NULL,
  address         VARCHAR(255) NOT NULL,
  payment_method  ENUM('cod','whish') NOT NULL,
  whish_phone     VARCHAR(30)  NULL,
  whish_ref       VARCHAR(60)  NULL,
  subtotal        DECIMAL(10,2) NOT NULL,        -- after sale prices
  points_used     INT NOT NULL DEFAULT 0,
  points_discount DECIMAL(10,2) NOT NULL DEFAULT 0,
  points_earned   INT NOT NULL DEFAULT 0,
  total           DECIMAL(10,2) NOT NULL,        -- what the customer pays
  status          ENUM('pending','paid','delivered','cancelled') NOT NULL DEFAULT 'pending',
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

-- Every change of stock is written down (new product, restock, sale, manual fix).
CREATE TABLE stock_movements (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT NOT NULL,
  change_qty  INT NOT NULL,                       -- + added, - removed
  stock_after INT NOT NULL,
  reason      ENUM('new','restock','sale','adjust') NOT NULL,
  note        VARCHAR(255) NULL,
  order_id    INT NULL,
  admin_id    INT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id)   REFERENCES orders(id)   ON DELETE SET NULL,
  FOREIGN KEY (admin_id)   REFERENCES admins(id)   ON DELETE SET NULL
);

-- Every change of points is written down: earn, redeem, bonus, welcome gift,
-- and automatic card upgrades (type 'upgrade', note "Upgraded Silver → Gold").
CREATE TABLE points_transactions (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  order_id    INT NULL,
  type        ENUM('earn','redeem','bonus','welcome','upgrade') NOT NULL,
  points      INT NOT NULL,                       -- + earned, - spent
  note        VARCHAR(255) NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id)    REFERENCES orders(id)    ON DELETE SET NULL
);

CREATE TABLE order_items (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  order_id   INT NOT NULL,
  product_id INT NULL,
  name       VARCHAR(100) NOT NULL,
  qty        INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  on_sale    TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (order_id)   REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

INSERT INTO loyalty_tiers (id, name, min_lifetime_pts, multiplier, color, upgrade_bonus) VALUES
(1, 'Silver',   0,    1.00, '#94a3b8', 0),
(2, 'Gold',     2000, 1.50, '#eab308', 100),
(3, 'Platinum', 6000, 2.00, '#6366f1', 250);

-- Sample cards for the demo
INSERT INTO customers (card_number, full_name, phone, address, points, lifetime_points, total_spent, tier_id) VALUES
('FM-1000-0001', 'Demo Customer', '+961 71 000 001', 'Beirut, Hamra',     850,  1400, 140.00, 1),
('FM-1000-0002', 'Gold Member',   '+961 71 000 002', 'Jounieh',          2300,  3100, 260.00, 2),
('FM-1000-0003', 'VIP Platinum',  '+961 71 000 003', 'Tripoli',          5200,  7400, 520.00, 3);

INSERT INTO points_transactions (customer_id, type, points, note) VALUES
(1, 'welcome', 50, 'Welcome gift'), (1, 'earn', 1350, 'Past purchases'), (1, 'redeem', -550, 'Used at checkout'),
(2, 'welcome', 50, 'Welcome gift'), (2, 'earn', 3050, 'Past purchases'), (2, 'redeem', -800, 'Used at checkout'),
(3, 'welcome', 50, 'Welcome gift'), (3, 'earn', 7350, 'Past purchases'), (3, 'redeem', -2200, 'Used at checkout');

-- Sample products. Expiry dates are relative to today so the
-- sale corner always has something in it.
INSERT INTO products (name, brand, category, price, stock, expiry_date, color, shape) VALUES
('Fresh Milk 1L', 'Candia', 'Dairy', 1.50, 30, CURDATE() + INTERVAL 2 DAY, '#ffffff', 'bottle'),
('Fresh Milk 1L', 'Taanayel', 'Dairy', 1.45, 25, CURDATE() + INTERVAL 14 DAY, '#f0fdf4', 'bottle'),
('Fresh Milk 1L', 'Almarai', 'Dairy', 1.60, 20, CURDATE() + INTERVAL 14 DAY, '#ffffff', 'bottle'),
('Laban 500g', 'Taanayel', 'Dairy', 1.20, 25, CURDATE() + INTERVAL 5 DAY, '#f0fdf4', 'box'),
('Laban 500g', 'Dairy Khoury', 'Dairy', 1.25, 20, CURDATE() + INTERVAL 17 DAY, '#ffffff', 'box'),
('Cheddar Cheese', 'Kraft', 'Dairy', 4.75, 20, CURDATE() + INTERVAL 40 DAY, '#1d4ed8', 'box'),
('Cheddar Cheese', 'President', 'Dairy', 4.95, 18, CURDATE() + INTERVAL 70 DAY, '#1e3a8a', 'box'),
('Greek Yogurt', 'Taanayel', 'Dairy', 2.10, 25, CURDATE() + INTERVAL 1 DAY, '#f0fdf4', 'can'),
('Greek Yogurt', 'Almarai', 'Dairy', 2.25, 20, CURDATE() + INTERVAL 13 DAY, '#ffffff', 'can'),
('Butter 200g', 'President', 'Dairy', 3.25, 18, CURDATE() + INTERVAL 60 DAY, '#1e3a8a', 'box'),
('Butter 200g', 'Lurpak', 'Dairy', 3.90, 15, CURDATE() + INTERVAL 90 DAY, '#e5e7eb', 'box'),
('Orange Juice 1L', 'Maccaw', 'Drinks', 2.50, 30, CURDATE() + INTERVAL 6 DAY, '#f97316', 'bottle'),
('Orange Juice 1L', 'Tropicana', 'Drinks', 2.90, 25, CURDATE() + INTERVAL 18 DAY, '#fb923c', 'bottle'),
('Orange Juice 1L', 'Almarai', 'Drinks', 2.40, 25, CURDATE() + INTERVAL 18 DAY, '#fdba74', 'bottle'),
('Cola 330ml', 'Pepsi', 'Drinks', 0.90, 60, CURDATE() + INTERVAL 200 DAY, '#1e40af', 'can'),
('Cola 330ml', 'Coca-Cola', 'Drinks', 0.95, 60, CURDATE() + INTERVAL 230 DAY, '#dc2626', 'can'),
('Mineral Water 1.5L', 'Tannourine', 'Drinks', 0.60, 60, CURDATE() + INTERVAL 365 DAY, '#e0f2fe', 'bottle'),
('Mineral Water 1.5L', 'Sannine', 'Drinks', 0.55, 60, CURDATE() + INTERVAL 395 DAY, '#dcfce7', 'bottle'),
('Mineral Water 1.5L', 'Aquafina', 'Drinks', 0.65, 50, CURDATE() + INTERVAL 395 DAY, '#dbeafe', 'bottle'),
('Iced Tea 500ml', 'Lipton', 'Drinks', 1.40, 35, CURDATE() + INTERVAL 90 DAY, '#facc15', 'bottle'),
('Iced Tea 500ml', 'Nestea', 'Drinks', 1.35, 30, CURDATE() + INTERVAL 120 DAY, '#fde68a', 'bottle'),
('Energy Drink 250ml', 'Red Bull', 'Drinks', 2.20, 35, CURDATE() + INTERVAL 150 DAY, '#cbd5e1', 'can'),
('Energy Drink 250ml', 'Monster', 'Drinks', 2.40, 30, CURDATE() + INTERVAL 180 DAY, '#111827', 'can'),
('Energy Drink 250ml', 'XXL', 'Drinks', 1.50, 30, CURDATE() + INTERVAL 180 DAY, '#0f172a', 'can'),
('Potato Chips', 'Lay\'s', 'Snacks', 1.75, 40, CURDATE() + INTERVAL 80 DAY, '#facc15', 'bag'),
('Potato Chips', 'Master', 'Snacks', 1.25, 40, CURDATE() + INTERVAL 110 DAY, '#ea580c', 'bag'),
('Chocolate Bar', 'Cadbury', 'Snacks', 1.25, 40, CURDATE() + INTERVAL 120 DAY, '#4c1d95', 'box'),
('Chocolate Bar', 'Milka', 'Snacks', 1.35, 35, CURDATE() + INTERVAL 150 DAY, '#a78bfa', 'box'),
('Chocolate Bar', 'Galaxy', 'Snacks', 1.20, 35, CURDATE() + INTERVAL 150 DAY, '#4a2511', 'box'),
('Cookies', 'Oreo', 'Snacks', 2.30, 30, CURDATE() + INTERVAL 4 DAY, '#1d4ed8', 'box'),
('Cookies', 'Gandour', 'Snacks', 1.90, 30, CURDATE() + INTERVAL 16 DAY, '#dc2626', 'box'),
('Popcorn', 'Pop Secret', 'Snacks', 1.90, 25, CURDATE() + INTERVAL 100 DAY, '#1e40af', 'bag'),
('Popcorn', 'Act II', 'Snacks', 1.80, 25, CURDATE() + INTERVAL 130 DAY, '#dc2626', 'bag'),
('Pretzels', 'Snyder\'s', 'Snacks', 1.60, 25, CURDATE() + INTERVAL 70 DAY, '#1e3a8a', 'bag'),
('Pretzels', 'Master', 'Snacks', 1.30, 25, CURDATE() + INTERVAL 100 DAY, '#ea580c', 'bag'),
('Pasta 500g', 'Barilla', 'Pantry', 1.30, 40, CURDATE() + INTERVAL 300 DAY, '#1e40af', 'box'),
('Pasta 500g', 'Panzani', 'Pantry', 1.20, 35, CURDATE() + INTERVAL 330 DAY, '#facc15', 'box'),
('Rice 1kg', 'Ben\'s Original', 'Pantry', 2.80, 30, CURDATE() + INTERVAL 400 DAY, '#ea580c', 'bag'),
('Rice 1kg', 'Sunwhite', 'Pantry', 2.50, 30, CURDATE() + INTERVAL 430 DAY, '#ffffff', 'bag'),
('Olive Oil 750ml', 'Al Wadi Al Akhdar', 'Pantry', 8.50, 20, CURDATE() + INTERVAL 500 DAY, '#14532d', 'bottle'),
('Olive Oil 750ml', 'Zejd', 'Pantry', 9.90, 15, CURDATE() + INTERVAL 530 DAY, '#fefce8', 'bottle'),
('Olive Oil 750ml', 'Bertolli', 'Pantry', 9.20, 15, CURDATE() + INTERVAL 530 DAY, '#166534', 'bottle'),
('Tomato Paste', 'Cortas', 'Pantry', 1.10, 35, CURDATE() + INTERVAL 7 DAY, '#b91c1c', 'can'),
('Tomato Paste', 'Al Wadi Al Akhdar', 'Pantry', 1.05, 30, CURDATE() + INTERVAL 19 DAY, '#14532d', 'can'),
('Tuna Can', 'Al Alali', 'Pantry', 2.40, 40, CURDATE() + INTERVAL 600 DAY, '#b91c1c', 'can'),
('Tuna Can', 'Rio Mare', 'Pantry', 2.90, 35, CURDATE() + INTERVAL 630 DAY, '#1e40af', 'can'),
('Sliced Bread', 'Wooden Bakery', 'Bakery', 1.80, 25, CURDATE() + INTERVAL 3 DAY, '#7c2d12', 'bag'),
('Sliced Bread', 'Moulin d\'Or', 'Bakery', 1.60, 20, CURDATE() + INTERVAL 15 DAY, '#1e3a8a', 'bag'),
('Croissants x4', 'Wooden Bakery', 'Bakery', 3.20, 15, CURDATE() + INTERVAL 2 DAY, '#7c2d12', 'box'),
('Croissants x4', '7 Days', 'Bakery', 2.50, 20, CURDATE() + INTERVAL 14 DAY, '#ef4444', 'box'),
('Kaak', 'Abou Arab', 'Bakery', 1.00, 20, CURDATE() + INTERVAL 12 DAY, '#c2410c', 'bag'),
('Kaak', 'Wooden Bakery', 'Bakery', 1.25, 15, CURDATE() + INTERVAL 24 DAY, '#7c2d12', 'bag'),
('Dish Soap', 'Fairy', 'Household', 2.90, 30, NULL, '#16a34a', 'bottle'),
('Dish Soap', 'Pril', 'Household', 2.60, 25, NULL, '#84cc16', 'bottle'),
('Paper Towels', 'Fine', 'Household', 3.60, 25, NULL, '#0ea5e9', 'bag'),
('Paper Towels', 'Bounty', 'Household', 4.20, 20, NULL, '#ffffff', 'bag'),
('Laundry Powder', 'Ariel', 'Household', 7.90, 15, NULL, '#15803d', 'box'),
('Laundry Powder', 'Persil', 'Household', 7.50, 15, NULL, '#dc2626', 'box'),
('Laundry Powder', 'Tide', 'Household', 6.90, 15, NULL, '#f97316', 'box'),
('Shampoo', 'Head & Shoulders', 'Household', 4.20, 20, NULL, '#1d4ed8', 'bottle'),
('Shampoo', 'Pantene', 'Household', 4.50, 20, NULL, '#fef3c7', 'bottle'),
('Shampoo', 'Garnier', 'Household', 3.90, 20, NULL, '#16a34a', 'bottle'),
('Toothpaste', 'Colgate', 'Household', 2.10, 30, NULL, '#dc2626', 'box'),
('Toothpaste', 'Signal', 'Household', 1.90, 30, NULL, '#ffffff', 'box'),
('Toothpaste', 'Sensodyne', 'Household', 3.40, 20, NULL, '#1e40af', 'box');

-- Opening stock for the history
INSERT INTO stock_movements (product_id, change_qty, stock_after, reason, note)
SELECT id, stock, stock, 'new', 'Opening stock' FROM products;
