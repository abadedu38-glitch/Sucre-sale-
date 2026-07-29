-- Habilitar extensión para UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Tabla: ingredients
CREATE TABLE ingredients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    current_stock NUMERIC DEFAULT 0,
    unit TEXT NOT NULL,
    min_stock NUMERIC DEFAULT 0,
    unit_cost NUMERIC DEFAULT 0,
    density NUMERIC,
    status TEXT DEFAULT 'active'
);

-- Tabla: recipes
CREATE TABLE recipes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    yields NUMERIC DEFAULT 1,
    yield_unit TEXT DEFAULT 'u'
);

-- Tabla: recipe_ingredients (relación muchos a muchos)
CREATE TABLE recipe_ingredients (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipe_id UUID REFERENCES recipes(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE CASCADE,
    amount NUMERIC NOT NULL,
    unit TEXT NOT NULL
);

-- Tabla: purchases (Órdenes de Compra)
CREATE TABLE purchases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier TEXT,
    date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    status TEXT DEFAULT 'Pendiente'
);

-- Tabla: purchase_items
CREATE TABLE purchase_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purchase_id UUID REFERENCES purchases(id) ON DELETE CASCADE,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE CASCADE,
    ordered_qty NUMERIC NOT NULL,
    received_qty NUMERIC DEFAULT 0,
    cost NUMERIC DEFAULT 0,
    unit TEXT
);

-- Tabla: productions
CREATE TABLE productions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    recipe_id UUID REFERENCES recipes(id) ON DELETE CASCADE,
    recipe_name TEXT NOT NULL,
    batches NUMERIC NOT NULL,
    total_units_produced NUMERIC NOT NULL,
    yield_unit TEXT,
    user_name TEXT
);

-- Tabla: sales
CREATE TABLE sales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    user_name TEXT
);

-- Tabla: sale_items
CREATE TABLE sale_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    recipe_id UUID REFERENCES recipes(id) ON DELETE CASCADE,
    recipe_name TEXT NOT NULL,
    quantity NUMERIC NOT NULL
);

-- Tabla: history (Bitácora inmutable)
CREATE TABLE history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    action TEXT NOT NULL,
    ingredient_id UUID REFERENCES ingredients(id) ON DELETE SET NULL,
    ingredient_name TEXT NOT NULL,
    change NUMERIC NOT NULL,
    new_stock NUMERIC NOT NULL,
    unit TEXT NOT NULL,
    user_name TEXT,
    details TEXT
);

-- ==========================================
-- Configuración de Tiempo Real (Realtime)
-- ==========================================

-- Establecer REPLICA IDENTITY FULL para capturar el registro completo en UPDATE/DELETE
ALTER TABLE ingredients REPLICA IDENTITY FULL;
ALTER TABLE recipes REPLICA IDENTITY FULL;
ALTER TABLE recipe_ingredients REPLICA IDENTITY FULL;
ALTER TABLE purchases REPLICA IDENTITY FULL;
ALTER TABLE purchase_items REPLICA IDENTITY FULL;
ALTER TABLE productions REPLICA IDENTITY FULL;
ALTER TABLE sales REPLICA IDENTITY FULL;
ALTER TABLE sale_items REPLICA IDENTITY FULL;
ALTER TABLE history REPLICA IDENTITY FULL;

-- Agregar tablas a la publicación de Supabase Realtime
DROP PUBLICATION IF EXISTS supabase_realtime;
CREATE PUBLICATION supabase_realtime FOR TABLE 
    ingredients, 
    recipes, 
    recipe_ingredients, 
    purchases, 
    purchase_items, 
    productions, 
    sales, 
    sale_items, 
    history;
