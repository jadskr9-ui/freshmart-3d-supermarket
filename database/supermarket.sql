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
  category    VARCHAR(50)   NOT NULL,
  price       DECIMAL(10,2) NOT NULL,
  stock       INT           NOT NULL DEFAULT 0,
  expiry_date DATE          NULL,
  color       VARCHAR(7)    NOT NULL DEFAULT '#3b82f6',
  shape       ENUM('box','bottle','can','bag') NOT NULL DEFAULT 'box',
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
INSERT INTO products (name, category, price, stock, expiry_date, color, shape) VALUES
('Fresh Milk 1L',      'Dairy',     1.50, 40, CURDATE() + INTERVAL 2 DAY,   '#f8fafc', 'bottle'),
('Laban 500g',         'Dairy',     1.20, 30, CURDATE() + INTERVAL 5 DAY,   '#e0f2fe', 'box'),
('Cheddar Cheese',     'Dairy',     4.75, 25, CURDATE() + INTERVAL 40 DAY,  '#facc15', 'box'),
('Greek Yogurt',       'Dairy',     2.10, 35, CURDATE() + INTERVAL 1 DAY,   '#dbeafe', 'can'),
('Butter 200g',        'Dairy',     3.25, 20, CURDATE() + INTERVAL 60 DAY,  '#fde68a', 'box'),
('Orange Juice',       'Drinks',    2.50, 50, CURDATE() + INTERVAL 6 DAY,   '#fb923c', 'bottle'),
('Cola Can',           'Drinks',    0.90, 80, CURDATE() + INTERVAL 200 DAY, '#dc2626', 'can'),
('Mineral Water 1.5L', 'Drinks',    0.60, 100,CURDATE() + INTERVAL 365 DAY, '#38bdf8', 'bottle'),
('Iced Tea',           'Drinks',    1.40, 45, CURDATE() + INTERVAL 90 DAY,  '#a16207', 'bottle'),
('Energy Drink',       'Drinks',    2.20, 40, CURDATE() + INTERVAL 150 DAY, '#22c55e', 'can'),
('Potato Chips',       'Snacks',    1.75, 60, CURDATE() + INTERVAL 80 DAY,  '#eab308', 'bag'),
('Chocolate Bar',      'Snacks',    1.25, 70, CURDATE() + INTERVAL 120 DAY, '#78350f', 'box'),
('Cookies',            'Snacks',    2.30, 40, CURDATE() + INTERVAL 4 DAY,   '#d97706', 'box'),
('Popcorn',            'Snacks',    1.90, 35, CURDATE() + INTERVAL 100 DAY, '#fef3c7', 'bag'),
('Pretzels',           'Snacks',    1.60, 30, CURDATE() + INTERVAL 70 DAY,  '#b45309', 'bag'),
('Pasta 500g',         'Pantry',    1.30, 55, CURDATE() + INTERVAL 300 DAY, '#fbbf24', 'box'),
('Rice 1kg',           'Pantry',    2.80, 45, CURDATE() + INTERVAL 400 DAY, '#f5f5f4', 'bag'),
('Olive Oil',          'Pantry',    8.50, 25, CURDATE() + INTERVAL 500 DAY, '#65a30d', 'bottle'),
('Tomato Sauce',       'Pantry',    1.10, 50, CURDATE() + INTERVAL 7 DAY,   '#b91c1c', 'can'),
('Tuna Can',           'Pantry',    2.40, 60, CURDATE() + INTERVAL 600 DAY, '#0ea5e9', 'can'),
('Sliced Bread',       'Bakery',    1.80, 30, CURDATE() + INTERVAL 3 DAY,   '#d6a35c', 'bag'),
('Croissants x4',      'Bakery',    3.20, 20, CURDATE() + INTERVAL 2 DAY,   '#f59e0b', 'box'),
('Kaak',               'Bakery',    1.00, 25, CURDATE() + INTERVAL 12 DAY,  '#c2410c', 'bag'),
('Dish Soap',          'Household', 2.90, 40, NULL,                         '#4ade80', 'bottle'),
('Paper Towels',       'Household', 3.60, 30, NULL,                         '#f1f5f9', 'bag'),
('Laundry Powder',     'Household', 7.90, 20, NULL,                         '#2563eb', 'box'),
('Shampoo',            'Household', 4.20, 25, NULL,                         '#c084fc', 'bottle'),
('Toothpaste',         'Household', 2.10, 45, NULL,                         '#f43f5e', 'box');

-- Opening stock for the history
INSERT INTO stock_movements (product_id, change_qty, stock_after, reason, note)
SELECT id, stock, stock, 'new', 'Opening stock' FROM products;
