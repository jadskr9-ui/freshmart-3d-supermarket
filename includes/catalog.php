<?php
/*
 * The brands sold in the store (used once, when an older database is upgraded:
 * includes/migrate.php gives every old product its first brand and adds the others).
 * [name, category, shape, days until expiry (null = never), [[brand, price, stock, colour], ...], old name]
 */
const BRAND_CATALOG = [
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
