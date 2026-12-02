-- Migration: Stage 3 - Vehicle & Trip Management Module + Supabase RLS
-- Target: Supabase PostgreSQL Database

-- 1. Vehicles Fleet Table
CREATE TABLE IF NOT EXISTS vehicles (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    vehicle_type VARCHAR(40) NOT NULL DEFAULT 'Car',
    registration_no VARCHAR(40) DEFAULT '',
    default_capacity INTEGER,
    default_driver VARCHAR(100) NOT NULL DEFAULT 'Damru',
    default_driver_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    visual_key VARCHAR(40) NOT NULL DEFAULT 'car',
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Vehicle Trips Table
CREATE TABLE IF NOT EXISTS trips (
    id VARCHAR(36) PRIMARY KEY,
    bill_number VARCHAR(50) UNIQUE NOT NULL,
    customer_name VARCHAR(150) NOT NULL,
    customer_id VARCHAR(36) REFERENCES customers(id) ON DELETE SET NULL,
    season_id VARCHAR(36) REFERENCES seasons(id) ON DELETE SET NULL,
    vehicle_id VARCHAR(36) NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    vehicle_name VARCHAR(100) NOT NULL,
    vehicle_type VARCHAR(40) NOT NULL DEFAULT 'Car',
    driver_name VARCHAR(100) NOT NULL DEFAULT 'Damru',
    driver_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    trip_date DATE NOT NULL,
    trip_time VARCHAR(10),
    from_location VARCHAR(200) NOT NULL,
    to_location VARCHAR(200) NOT NULL,
    passenger_count INTEGER,
    pricing_type VARCHAR(20) NOT NULL CHECK (pricing_type IN ('fixed', 'per_km', 'custom')),
    distance_km DECIMAL(10,2),
    rate_per_km DECIMAL(10,2),
    calculated_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    final_amount DECIMAL(12,2) NOT NULL CHECK (final_amount >= 0),
    amount_paid DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
    remaining_balance DECIMAL(12,2) NOT NULL DEFAULT 0,
    payment_status VARCHAR(20) NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Paid', 'Partial', 'Unpaid')),
    payment_method VARCHAR(40),
    bill_generated INTEGER NOT NULL DEFAULT 0,
    bill_generated_at TIMESTAMP,
    notes TEXT,
    created_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Trip Payments History Table
CREATE TABLE IF NOT EXISTS trip_payments (
    id VARCHAR(36) PRIMARY KEY,
    trip_id VARCHAR(36) NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(40),
    payment_date DATE NOT NULL,
    notes TEXT,
    created_by VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Backfill new optional link columns on existing deployments
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS default_driver_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS season_id VARCHAR(36) REFERENCES seasons(id) ON DELETE SET NULL;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS driver_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_trips_date ON trips(trip_date);
CREATE INDEX IF NOT EXISTS idx_trips_vehicle ON trips(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_trips_customer ON trips(customer_id);
CREATE INDEX IF NOT EXISTS idx_trips_season ON trips(season_id);
CREATE INDEX IF NOT EXISTS idx_trips_driver_user ON trips(driver_user_id);
CREATE INDEX IF NOT EXISTS idx_trips_payment_status ON trips(payment_status);
CREATE INDEX IF NOT EXISTS idx_trips_bill_number ON trips(bill_number);
CREATE INDEX IF NOT EXISTS idx_trip_payments_trip ON trip_payments(trip_id);

-- 4. Seed initial vehicle fleet only if empty
INSERT INTO vehicles (id, name, vehicle_type, registration_no, default_capacity, default_driver, visual_key, status, notes)
SELECT * FROM (VALUES
    ('veh-rta-car', 'RTA Car', 'Car', '', 4, 'Damru', 'sedan', 'active', 'Primary organization car'),
    ('veh-alto-car', 'Alto Car', 'Car', '', 4, 'Damru', 'hatchback', 'active', 'Compact organization car'),
    ('veh-auto-01', 'Auto', 'Auto', '', NULL, 'Damru', 'auto', 'active', 'Organization auto rickshaw')
) AS seed(id, name, vehicle_type, registration_no, default_capacity, default_driver, visual_key, status, notes)
WHERE NOT EXISTS (SELECT 1 FROM vehicles LIMIT 1);

-- 5. Enable Supabase Row Level Security (RLS)
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_payments ENABLE ROW LEVEL SECURITY;

-- Service role full access (Express backend enforces JWT + RBAC)
DROP POLICY IF EXISTS "Allow service_role full access on vehicles" ON vehicles;
CREATE POLICY "Allow service_role full access on vehicles" ON vehicles TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role full access on trips" ON trips;
CREATE POLICY "Allow service_role full access on trips" ON trips TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow service_role full access on trip_payments" ON trip_payments;
CREATE POLICY "Allow service_role full access on trip_payments" ON trip_payments TO service_role USING (true) WITH CHECK (true);
