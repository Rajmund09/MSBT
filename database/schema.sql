-- MAHALAXMI SAMPRAT BEHARA TRADERS (MSBT)
-- Production PostgreSQL Database Schema

-- 1. Users Table (Role-based Access Control)
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('Owner', 'Co-Owner', 'Manager', 'Accountant', 'Employee')),
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(15),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    permissions TEXT,
    profile_photo TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Seasons Table
CREATE TABLE IF NOT EXISTS seasons (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE,
    status VARCHAR(20) DEFAULT 'Active' CHECK (status IN ('Active', 'Closed', 'Archived')),
    created_by VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Customers Table
CREATE TABLE IF NOT EXISTS customers (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(15) NOT NULL,
    village VARCHAR(100) NOT NULL,
    address TEXT,
    notes TEXT,
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Entries Table (Supporting Trip, Hour, and Commodity/Trade operations)
CREATE TABLE IF NOT EXISTS entries (
    id VARCHAR(36) PRIMARY KEY,
    customer_id VARCHAR(36) REFERENCES customers(id) ON DELETE RESTRICT,
    season_id VARCHAR(36) REFERENCES seasons(id) ON DELETE RESTRICT,
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('Trip', 'Hour', 'Trade', 'Minute')),
    rate DECIMAL(10,2) NOT NULL CHECK (rate >= 0),
    quantity DECIMAL(10,2) NOT NULL CHECK (quantity > 0),
    total_amount DECIMAL(12,2) GENERATED ALWAYS AS (rate * quantity) STORED,
    description TEXT,
    entry_date DATE NOT NULL,
    created_by VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Payments Table (Receipts, Collection tracking)
CREATE TABLE IF NOT EXISTS payments (
    id VARCHAR(36) PRIMARY KEY,
    customer_id VARCHAR(36) REFERENCES customers(id) ON DELETE RESTRICT,
    season_id VARCHAR(36) REFERENCES seasons(id) ON DELETE RESTRICT,
    amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    payment_mode VARCHAR(20) NOT NULL CHECK (payment_mode IN ('Cash', 'Bank Transfer', 'UPI', 'Cheque')),
    reference_no VARCHAR(100),
    payment_date DATE NOT NULL,
    notes TEXT,
    created_by VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Invoices Table
CREATE TABLE IF NOT EXISTS invoices (
    id VARCHAR(36) PRIMARY KEY,
    invoice_no VARCHAR(50) UNIQUE NOT NULL,
    customer_id VARCHAR(36) REFERENCES customers(id),
    season_id VARCHAR(36) REFERENCES seasons(id),
    billing_date DATE NOT NULL,
    total_revenue DECIMAL(12,2) NOT NULL,
    total_paid DECIMAL(12,2) NOT NULL,
    due_amount DECIMAL(12,2) NOT NULL,
    metadata JSONB, -- Stores specific entry IDs & payment IDs covered by invoice
    created_by VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. Audit Logging Table
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL,
    target_table VARCHAR(50),
    target_id VARCHAR(36),
    details TEXT,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Optimization & Performance Indexes
CREATE INDEX IF NOT EXISTS idx_entries_customer ON entries(customer_id);
CREATE INDEX IF NOT EXISTS idx_entries_season ON entries(season_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_season ON payments(season_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);

-- 8. Tasks Table
CREATE TABLE IF NOT EXISTS tasks (
    id VARCHAR(36) PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    due_date DATE NOT NULL,
    due_time VARCHAR(5),
    assigned_to VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    customer_id VARCHAR(36) REFERENCES customers(id) ON DELETE SET NULL,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    created_by VARCHAR(36) REFERENCES users(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assigned_to);

-- 9. Vehicles Table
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

-- 10. Trips Table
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

-- 11. Trip Payments Table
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

CREATE INDEX IF NOT EXISTS idx_trips_date ON trips(trip_date);
CREATE INDEX IF NOT EXISTS idx_trips_vehicle ON trips(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_trips_customer ON trips(customer_id);
CREATE INDEX IF NOT EXISTS idx_trips_season ON trips(season_id);
CREATE INDEX IF NOT EXISTS idx_trips_driver_user ON trips(driver_user_id);
CREATE INDEX IF NOT EXISTS idx_trips_payment_status ON trips(payment_status);
CREATE INDEX IF NOT EXISTS idx_trips_bill_number ON trips(bill_number);
CREATE INDEX IF NOT EXISTS idx_trip_payments_trip ON trip_payments(trip_id);
