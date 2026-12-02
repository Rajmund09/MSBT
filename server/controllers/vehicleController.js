const db = require('../config/db');
const { handleControllerError } = require('../utils/errorHandler');

const genId = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const round2 = (val) => Math.round((Number(val) || 0) * 100) / 100;

const VALID_PRICING_TYPES = ['fixed', 'per_km', 'custom'];
const VALID_PAYMENT_STATUSES = ['Paid', 'Partial', 'Unpaid'];
const VALID_VEHICLE_VISUALS = ['sedan', 'hatchback', 'auto', 'suv', 'van', 'car'];

/**
 * Compute authoritative payment totals & status from final amount and amount paid.
 */
function computePaymentState(finalAmountRaw, amountPaidRaw) {
  const finalAmount = round2(finalAmountRaw);
  const amountPaid = round2(amountPaidRaw);

  if (Number.isNaN(finalAmount) || finalAmount < 0) {
    return { error: 'Final trip amount must be a valid non-negative number.' };
  }
  if (Number.isNaN(amountPaid) || amountPaid < 0) {
    return { error: 'Amount paid cannot be negative.' };
  }
  if (amountPaid > finalAmount) {
    return { error: 'Amount paid cannot exceed the total trip amount.' };
  }

  const remainingBalance = round2(finalAmount - amountPaid);
  let paymentStatus = 'Unpaid';
  if (finalAmount === 0) {
    paymentStatus = 'Paid';
  } else if (remainingBalance <= 0) {
    paymentStatus = 'Paid';
  } else if (amountPaid > 0) {
    paymentStatus = 'Partial';
  }

  return {
    finalAmount,
    amountPaid,
    remainingBalance,
    paymentStatus,
  };
}

/**
 * Compute and validate pricing breakdown without hardcoding rates or making km mandatory.
 */
function computePricingState({ pricingType, distanceKm, ratePerKm, finalAmount }) {
  if (!VALID_PRICING_TYPES.includes(pricingType)) {
    return { error: 'Invalid pricing type. Must be fixed, per_km, or custom.' };
  }

  let parsedDistance = null;
  let parsedRate = null;
  let calculatedAmount = 0;

  if (pricingType === 'per_km') {
    parsedDistance = Number(distanceKm);
    parsedRate = Number(ratePerKm);
    if (Number.isNaN(parsedDistance) || parsedDistance <= 0) {
      return { error: 'Distance (km) must be greater than 0 for per-kilometer pricing.' };
    }
    if (Number.isNaN(parsedRate) || parsedRate < 0) {
      return { error: 'Rate per km must be a valid non-negative number.' };
    }
    parsedDistance = round2(parsedDistance);
    parsedRate = round2(parsedRate);
    calculatedAmount = round2(parsedDistance * parsedRate);
  } else {
    const base = finalAmount !== undefined && finalAmount !== '' ? Number(finalAmount) : NaN;
    if (Number.isNaN(base) || base < 0) {
      return { error: 'Trip amount must be a valid non-negative number.' };
    }
    calculatedAmount = round2(base);
  }

  const resolvedFinal =
    finalAmount !== undefined && finalAmount !== '' && finalAmount !== null
      ? round2(Number(finalAmount))
      : calculatedAmount;

  if (Number.isNaN(resolvedFinal) || resolvedFinal < 0) {
    return { error: 'Final payable amount must be a valid non-negative number.' };
  }

  return {
    pricingType,
    distanceKm: parsedDistance,
    ratePerKm: parsedRate,
    calculatedAmount,
    finalAmount: resolvedFinal,
  };
}

/**
 * Generate a unique sequential-style bill number for a trip date.
 */
async function generateUniqueBillNumber(tx, tripDate) {
  const dateCompact = String(tripDate || new Date().toISOString().split('T')[0]).replace(/-/g, '');
  const prefix = `MSBT-TR-${dateCompact}-`;
  const existing = await tx.query(
    'SELECT bill_number FROM trips WHERE bill_number LIKE ? ORDER BY bill_number DESC LIMIT 1',
    [`${prefix}%`]
  );

  let nextSeq = 1;
  if (existing.length > 0 && existing[0].bill_number) {
    const tail = existing[0].bill_number.slice(prefix.length);
    const parsed = parseInt(tail, 10);
    if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

async function writeAuditLog(executor, req, action, targetTable, targetId, details) {
  await executor.run(
    'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [genId('audit'), req.user.id, action, targetTable, targetId, details, req.ip]
  );
}

/**
 * Resolve optional Staff user linkage for a driver name or explicit user ID.
 */
async function resolveDriverLink(executor, driverUserId, driverName) {
  const safeName = driverName !== undefined && driverName !== null ? String(driverName).trim() : '';
  if (driverUserId) {
    const foundById = await executor.get('SELECT id, full_name, username FROM users WHERE id = ?', [driverUserId]);
    if (foundById) {
      return {
        driverUserId: foundById.id,
        driverName: safeName || foundById.full_name || foundById.username || 'Damru',
      };
    }
  }

  if (safeName) {
    const normalized = safeName.toLowerCase();
    const candidates = normalized === 'damaru' || normalized === 'damru' ? ['damru', 'damaru'] : [normalized];
    const placeholders = candidates.map(() => '?').join(',');
    const foundByName = await executor.get(
      `SELECT id, full_name, username FROM users WHERE LOWER(full_name) IN (${placeholders}) OR LOWER(username) IN (${placeholders}) LIMIT 1`,
      [...candidates, ...candidates]
    ).catch(() => null);
    if (foundByName) {
      return { driverUserId: foundByName.id, driverName: safeName };
    }
  }

  return { driverUserId: null, driverName: safeName || 'Damru' };
}

/**
 * Build shared SQL WHERE filter clauses for trips summary & listing.
 */
function buildTripFilterClauses(query = {}, alias = 't') {
  const { search, vehicleId, date, month, year, seasonId, customerId, driverUserId, driver, paymentStatus } = query;
  const clauses = [];
  const params = [];
  const col = (name) => (alias ? `${alias}.${name}` : name);

  if (search && String(search).trim()) {
    const term = `%${String(search).trim()}%`;
    clauses.push(`(LOWER(${col('customer_name')}) LIKE LOWER(?) OR LOWER(${col('bill_number')}) LIKE LOWER(?) OR LOWER(${col('driver_name')}) LIKE LOWER(?) OR LOWER(${col('from_location')}) LIKE LOWER(?) OR LOWER(${col('to_location')}) LIKE LOWER(?))`);
    params.push(term, term, term, term, term);
  }
  if (vehicleId) {
    clauses.push(`${col('vehicle_id')} = ?`);
    params.push(vehicleId);
  }
  if (date) {
    clauses.push(`${col('trip_date')} = ?`);
    params.push(date);
  }
  if (month && /^\d{4}-\d{2}$/.test(String(month))) {
    clauses.push(`strftime('%Y-%m', ${col('trip_date')}) = ?`);
    params.push(String(month));
  } else if (year && /^\d{4}$/.test(String(year))) {
    clauses.push(`strftime('%Y', ${col('trip_date')}) = ?`);
    params.push(String(year));
  }
  if (seasonId === '__none__') {
    clauses.push(`${col('season_id')} IS NULL`);
  } else if (seasonId) {
    clauses.push(`${col('season_id')} = ?`);
    params.push(seasonId);
  }
  if (customerId) {
    clauses.push(`${col('customer_id')} = ?`);
    params.push(customerId);
  }
  if (driverUserId) {
    clauses.push(`${col('driver_user_id')} = ?`);
    params.push(driverUserId);
  }
  if (driver && String(driver).trim()) {
    clauses.push(`LOWER(${col('driver_name')}) LIKE LOWER(?)`);
    params.push(`%${String(driver).trim()}%`);
  }
  if (paymentStatus && VALID_PAYMENT_STATUSES.includes(paymentStatus)) {
    clauses.push(`${col('payment_status')} = ?`);
    params.push(paymentStatus);
  }

  return {
    whereSQL: clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

// ─── FLEET (VEHICLES) ─────────────────────────────────────────────────────────

exports.getVehicles = async (req, res) => {
  try {
    const vehicles = await db.query(
      `SELECT v.*,
        du.full_name as default_driver_full_name,
        du.username as default_driver_username,
        COALESCE(agg.trip_count, 0) as trip_count,
        COALESCE(agg.total_revenue, 0) as total_revenue
       FROM vehicles v
       LEFT JOIN users du ON v.default_driver_user_id = du.id
       LEFT JOIN (
         SELECT vehicle_id, COUNT(*) as trip_count, COALESCE(SUM(final_amount), 0) as total_revenue
         FROM trips
         GROUP BY vehicle_id
       ) agg ON agg.vehicle_id = v.id
       ORDER BY CASE WHEN v.status = 'active' THEN 0 ELSE 1 END ASC, v.created_at ASC`
    );
    res.json(vehicles);
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch vehicle fleet');
  }
};

exports.createVehicle = async (req, res) => {
  const { name, vehicleType, registrationNo, defaultCapacity, defaultDriver, defaultDriverUserId, visualKey, notes } = req.body;

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Vehicle name is required.' });
  }

  const parsedCapacity =
    defaultCapacity !== undefined && defaultCapacity !== null && defaultCapacity !== ''
      ? parseInt(defaultCapacity, 10)
      : null;

  if (parsedCapacity !== null && (Number.isNaN(parsedCapacity) || parsedCapacity < 1)) {
    return res.status(400).json({ error: 'Vehicle capacity must be a positive whole number or left blank.' });
  }

  const safeVisual = VALID_VEHICLE_VISUALS.includes(visualKey) ? visualKey : 'car';
  const id = genId('veh');

  try {
    const driverLink = await resolveDriverLink(db, defaultDriverUserId, defaultDriver || 'Damru');
    await db.run(
      `INSERT INTO vehicles (id, name, vehicle_type, registration_no, default_capacity, default_driver, default_driver_user_id, visual_key, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        id,
        String(name).trim(),
        String(vehicleType || 'Car').trim(),
        String(registrationNo || '').trim(),
        parsedCapacity,
        driverLink.driverName,
        driverLink.driverUserId,
        safeVisual,
        String(notes || '').trim(),
      ]
    );

    await writeAuditLog(db, req, 'CREATE_VEHICLE', 'vehicles', id, `Added vehicle ${String(name).trim()} (${vehicleType || 'Car'})`);

    const created = await db.get('SELECT * FROM vehicles WHERE id = ?', [id]);
    res.status(201).json(created);
  } catch (err) {
    handleControllerError(req, res, err, 'Create vehicle');
  }
};

exports.updateVehicle = async (req, res) => {
  const { id } = req.params;
  const { name, vehicleType, registrationNo, defaultCapacity, defaultDriver, defaultDriverUserId, visualKey, status, notes } = req.body;

  try {
    const existing = await db.get('SELECT * FROM vehicles WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Vehicle not found.' });
    }

    const nextName = name !== undefined ? String(name).trim() : existing.name;
    if (!nextName) {
      return res.status(400).json({ error: 'Vehicle name cannot be empty.' });
    }

    let nextCapacity = existing.default_capacity;
    if (defaultCapacity !== undefined) {
      if (defaultCapacity === null || defaultCapacity === '') {
        nextCapacity = null;
      } else {
        const parsed = parseInt(defaultCapacity, 10);
        if (Number.isNaN(parsed) || parsed < 1) {
          return res.status(400).json({ error: 'Vehicle capacity must be a positive whole number or blank.' });
        }
        nextCapacity = parsed;
      }
    }

    const nextStatus = status && ['active', 'inactive'].includes(status) ? status : existing.status;
    const nextVisual = visualKey && VALID_VEHICLE_VISUALS.includes(visualKey) ? visualKey : existing.visual_key;
    const nextDriverInput = defaultDriver !== undefined ? defaultDriver : existing.default_driver;
    const nextDriverUidInput = defaultDriverUserId !== undefined ? defaultDriverUserId : existing.default_driver_user_id;
    const driverLink = await resolveDriverLink(db, nextDriverUidInput, nextDriverInput);

    await db.run(
      `UPDATE vehicles
       SET name = ?, vehicle_type = ?, registration_no = ?, default_capacity = ?, default_driver = ?, default_driver_user_id = ?, visual_key = ?, status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        nextName,
        vehicleType !== undefined ? String(vehicleType).trim() : existing.vehicle_type,
        registrationNo !== undefined ? String(registrationNo).trim() : existing.registration_no,
        nextCapacity,
        driverLink.driverName,
        driverLink.driverUserId,
        nextVisual,
        nextStatus,
        notes !== undefined ? String(notes).trim() : existing.notes,
        id,
      ]
    );

    await writeAuditLog(db, req, 'UPDATE_VEHICLE', 'vehicles', id, `Updated vehicle ${nextName}`);
    const updated = await db.get('SELECT * FROM vehicles WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    handleControllerError(req, res, err, 'Update vehicle');
  }
};

// ─── TRIPS & BILLING ──────────────────────────────────────────────────────────

exports.getTripSummary = async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const { whereSQL, params } = buildTripFilterClauses(req.query, '');
    const totals = await db.get(
      `SELECT
        COUNT(*) as total_trips,
        COALESCE(SUM(final_amount), 0) as total_revenue,
        COALESCE(SUM(amount_paid), 0) as total_collected,
        COALESCE(SUM(remaining_balance), 0) as pending_payments,
        SUM(CASE WHEN trip_date = ? THEN 1 ELSE 0 END) as today_trips,
        COALESCE(SUM(CASE WHEN trip_date = ? THEN final_amount ELSE 0 END), 0) as today_revenue,
        SUM(CASE WHEN payment_status = 'Paid' THEN 1 ELSE 0 END) as paid_count,
        SUM(CASE WHEN payment_status = 'Partial' THEN 1 ELSE 0 END) as partial_count,
        SUM(CASE WHEN payment_status = 'Unpaid' THEN 1 ELSE 0 END) as unpaid_count
       FROM trips${whereSQL}`,
      [today, today, ...params]
    );

    res.json({
      totalTrips: Number(totals?.total_trips) || 0,
      todayTrips: Number(totals?.today_trips) || 0,
      totalRevenue: round2(totals?.total_revenue),
      totalCollected: round2(totals?.total_collected),
      pendingPayments: round2(totals?.pending_payments),
      todayRevenue: round2(totals?.today_revenue),
      paidCount: Number(totals?.paid_count) || 0,
      partialCount: Number(totals?.partial_count) || 0,
      unpaidCount: Number(totals?.unpaid_count) || 0,
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch trip summary');
  }
};

exports.getTrips = async (req, res) => {
  try {
    const { whereSQL, params } = buildTripFilterClauses(req.query, 't');
    const trips = await db.query(
      `SELECT t.*,
        v.visual_key, v.registration_no, v.default_capacity,
        s.name as season_name,
        du.full_name as driver_full_name,
        c.phone as customer_phone, c.village as customer_village
       FROM trips t
       LEFT JOIN vehicles v ON t.vehicle_id = v.id
       LEFT JOIN seasons s ON t.season_id = s.id
       LEFT JOIN users du ON t.driver_user_id = du.id
       LEFT JOIN customers c ON t.customer_id = c.id
       ${whereSQL}
       ORDER BY t.trip_date DESC, t.created_at DESC`,
      params
    );

    res.json(trips);
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch trips');
  }
};

exports.getTripById = async (req, res) => {
  const { id } = req.params;
  try {
    const trip = await db.get(
      `SELECT t.*, v.visual_key, v.registration_no, v.default_capacity,
        s.name as season_name, du.full_name as driver_full_name
       FROM trips t
       LEFT JOIN vehicles v ON t.vehicle_id = v.id
       LEFT JOIN seasons s ON t.season_id = s.id
       LEFT JOIN users du ON t.driver_user_id = du.id
       WHERE t.id = ?`,
      [id]
    );
    if (!trip) {
      return res.status(404).json({ error: 'Trip not found.' });
    }

    const payments = await db.query(
      'SELECT * FROM trip_payments WHERE trip_id = ? ORDER BY payment_date DESC, created_at DESC',
      [id]
    );

    res.json({ trip, payments });
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch trip details');
  }
};

exports.createTrip = async (req, res) => {
  const {
    customerName,
    customerId,
    seasonId,
    vehicleId,
    driverName,
    driverUserId,
    tripDate,
    tripTime,
    fromLocation,
    toLocation,
    passengerCount,
    pricingType,
    distanceKm,
    ratePerKm,
    finalAmount,
    amountPaid = 0,
    paymentMethod,
    notes,
    generateBill = false,
  } = req.body;

  if (!customerName || !String(customerName).trim()) {
    return res.status(400).json({ error: 'Customer name is required.' });
  }
  if (!vehicleId) {
    return res.status(400).json({ error: 'Please select a vehicle.' });
  }
  if (!tripDate) {
    return res.status(400).json({ error: 'Trip date is required.' });
  }
  if (!fromLocation || !String(fromLocation).trim() || !toLocation || !String(toLocation).trim()) {
    return res.status(400).json({ error: 'Both starting location (From) and destination (To) are required.' });
  }

  let parsedPassengers = null;
  if (passengerCount !== undefined && passengerCount !== null && passengerCount !== '') {
    parsedPassengers = parseInt(passengerCount, 10);
    if (Number.isNaN(parsedPassengers) || parsedPassengers < 1) {
      return res.status(400).json({ error: 'Passenger count must be at least 1 if provided.' });
    }
  }

  const pricing = computePricingState({ pricingType, distanceKm, ratePerKm, finalAmount });
  if (pricing.error) {
    return res.status(400).json({ error: pricing.error });
  }

  const payment = computePaymentState(pricing.finalAmount, amountPaid);
  if (payment.error) {
    return res.status(400).json({ error: payment.error });
  }

  try {
    const safeSeasonId = seasonId && String(seasonId).trim() ? String(seasonId).trim() : null;
    const safeCustomerId = customerId && String(customerId).trim() ? String(customerId).trim() : null;

    // Fetch vehicle, optional season, and optional staff driver in parallel (1 network RTT instead of 3)
    const [vehicle, seasonRow, preDriverLink] = await Promise.all([
      db.get('SELECT * FROM vehicles WHERE id = ?', [vehicleId]),
      safeSeasonId ? db.get('SELECT id, name FROM seasons WHERE id = ?', [safeSeasonId]) : Promise.resolve(null),
      resolveDriverLink(db, driverUserId || null, driverName || ''),
    ]);

    if (!vehicle) {
      return res.status(404).json({ error: 'Selected vehicle not found.' });
    }
    if (safeSeasonId && !seasonRow) {
      return res.status(404).json({ error: 'Selected season not found.' });
    }

    const driverLink = driverName || driverUserId
      ? preDriverLink
      : {
          driverUserId: vehicle.default_driver_user_id || null,
          driverName: vehicle.default_driver || 'Damru',
        };

    const tripId = genId('trip');
    const nowIso = new Date().toISOString();
    const billGeneratedFlag = generateBill ? 1 : 0;
    const billGeneratedAt = generateBill ? nowIso : null;
    const trimmedCustomerName = String(customerName).trim();
    const trimmedFrom = String(fromLocation).trim();
    const trimmedTo = String(toLocation).trim();
    const cleanTime = tripTime ? String(tripTime).trim() : null;
    const cleanMethod = paymentMethod ? String(paymentMethod).trim() : null;
    const cleanNotes = notes ? String(notes).trim() : null;

    const result = await db.withTransaction(async (tx) => {
      const billNumber = await generateUniqueBillNumber(tx, tripDate);

      await tx.run(
        `INSERT INTO trips (
          id, bill_number, customer_name, customer_id, season_id, vehicle_id, vehicle_name, vehicle_type,
          driver_name, driver_user_id, trip_date, trip_time, from_location, to_location, passenger_count,
          pricing_type, distance_km, rate_per_km, calculated_amount, final_amount,
          amount_paid, remaining_balance, payment_status, payment_method,
          bill_generated, bill_generated_at, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tripId,
          billNumber,
          trimmedCustomerName,
          safeCustomerId,
          safeSeasonId,
          vehicle.id,
          vehicle.name,
          vehicle.vehicle_type,
          driverLink.driverName,
          driverLink.driverUserId,
          tripDate,
          cleanTime,
          trimmedFrom,
          trimmedTo,
          parsedPassengers,
          pricing.pricingType,
          pricing.distanceKm,
          pricing.ratePerKm,
          pricing.calculatedAmount,
          payment.finalAmount,
          payment.amountPaid,
          payment.remainingBalance,
          payment.paymentStatus,
          cleanMethod,
          billGeneratedFlag,
          billGeneratedAt,
          cleanNotes,
          req.user.id,
        ]
      );

      let initialPaymentRow = null;
      if (payment.amountPaid > 0) {
        const tpayId = genId('tpay');
        const tpayMethod = cleanMethod || 'Cash';
        await tx.run(
          `INSERT INTO trip_payments (id, trip_id, amount, payment_method, payment_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [tpayId, tripId, payment.amountPaid, tpayMethod, tripDate, 'Initial trip payment', req.user.id]
        );
        initialPaymentRow = {
          id: tpayId,
          trip_id: tripId,
          amount: payment.amountPaid,
          payment_method: tpayMethod,
          payment_date: tripDate,
          notes: 'Initial trip payment',
          created_by: req.user.id,
          created_at: nowIso,
        };
      }

      await writeAuditLog(
        tx,
        req,
        generateBill ? 'CREATE_TRIP_AND_BILL' : 'CREATE_TRIP',
        'trips',
        tripId,
        `Created trip ${billNumber} for ${trimmedCustomerName} (${vehicle.name}: ${trimmedFrom} -> ${trimmedTo}) INR ${payment.finalAmount}`
      );

      return {
        trip: {
          id: tripId,
          bill_number: billNumber,
          customer_name: trimmedCustomerName,
          customer_id: safeCustomerId,
          season_id: safeSeasonId,
          season_name: seasonRow?.name || null,
          vehicle_id: vehicle.id,
          vehicle_name: vehicle.name,
          vehicle_type: vehicle.vehicle_type,
          visual_key: vehicle.visual_key,
          registration_no: vehicle.registration_no,
          default_capacity: vehicle.default_capacity,
          driver_name: driverLink.driverName,
          driver_user_id: driverLink.driverUserId,
          driver_full_name: driverLink.driverName,
          trip_date: tripDate,
          trip_time: cleanTime,
          from_location: trimmedFrom,
          to_location: trimmedTo,
          passenger_count: parsedPassengers,
          pricing_type: pricing.pricingType,
          distance_km: pricing.distanceKm,
          rate_per_km: pricing.ratePerKm,
          calculated_amount: pricing.calculatedAmount,
          final_amount: payment.finalAmount,
          amount_paid: payment.amountPaid,
          remaining_balance: payment.remainingBalance,
          payment_status: payment.paymentStatus,
          payment_method: cleanMethod,
          bill_generated: billGeneratedFlag,
          bill_generated_at: billGeneratedAt,
          notes: cleanNotes,
          created_by: req.user.id,
          created_at: nowIso,
          updated_at: nowIso,
        },
        payments: initialPaymentRow ? [initialPaymentRow] : [],
      };
    });

    res.status(201).json(result);
  } catch (err) {
    handleControllerError(req, res, err, 'Create vehicle trip');
  }
};

exports.updateTrip = async (req, res) => {
  const { id } = req.params;
  const {
    customerName,
    customerId,
    seasonId,
    vehicleId,
    driverName,
    driverUserId,
    tripDate,
    tripTime,
    fromLocation,
    toLocation,
    passengerCount,
    pricingType,
    distanceKm,
    ratePerKm,
    finalAmount,
    amountPaid,
    paymentMethod,
    notes,
  } = req.body;

  try {
    const cleanSeasonArg = seasonId !== undefined ? (seasonId && String(seasonId).trim() ? String(seasonId).trim() : null) : undefined;
    const [existing, reqVehicle, reqSeason, reqDriver] = await Promise.all([
      db.get('SELECT * FROM trips WHERE id = ?', [id]),
      vehicleId ? db.get('SELECT * FROM vehicles WHERE id = ?', [vehicleId]) : Promise.resolve(null),
      cleanSeasonArg ? db.get('SELECT id, name FROM seasons WHERE id = ?', [cleanSeasonArg]) : Promise.resolve(null),
      (driverUserId !== undefined || driverName !== undefined)
        ? resolveDriverLink(db, driverUserId, driverName)
        : Promise.resolve(null),
    ]);

    if (!existing) {
      return res.status(404).json({ error: 'Trip not found.' });
    }

    const nextCustomerName = customerName !== undefined ? String(customerName).trim() : existing.customer_name;
    const nextFrom = fromLocation !== undefined ? String(fromLocation).trim() : existing.from_location;
    const nextTo = toLocation !== undefined ? String(toLocation).trim() : existing.to_location;
    const nextTripDate = tripDate || existing.trip_date;

    if (!nextCustomerName || !nextFrom || !nextTo || !nextTripDate) {
      return res.status(400).json({ error: 'Customer name, trip date, From, and To are required.' });
    }

    const targetVehicleId = vehicleId || existing.vehicle_id;
    const vehicle = vehicleId ? reqVehicle : await db.get('SELECT * FROM vehicles WHERE id = ?', [targetVehicleId]);
    if (!vehicle) {
      return res.status(404).json({ error: 'Selected vehicle not found.' });
    }

    const nextSeasonId = cleanSeasonArg !== undefined ? cleanSeasonArg : existing.season_id;
    if (cleanSeasonArg && !reqSeason) {
      return res.status(404).json({ error: 'Selected season not found.' });
    }

    let parsedPassengers = existing.passenger_count;
    if (passengerCount !== undefined) {
      if (passengerCount === null || passengerCount === '') {
        parsedPassengers = null;
      } else {
        const p = parseInt(passengerCount, 10);
        if (Number.isNaN(p) || p < 1) {
          return res.status(400).json({ error: 'Passenger count must be at least 1 if provided.' });
        }
        parsedPassengers = p;
      }
    }

    const pricing = computePricingState({
      pricingType: pricingType || existing.pricing_type,
      distanceKm: distanceKm !== undefined ? distanceKm : existing.distance_km,
      ratePerKm: ratePerKm !== undefined ? ratePerKm : existing.rate_per_km,
      finalAmount: finalAmount !== undefined ? finalAmount : existing.final_amount,
    });
    if (pricing.error) {
      return res.status(400).json({ error: pricing.error });
    }

    const nextPaidRaw = amountPaid !== undefined ? amountPaid : existing.amount_paid;
    const payment = computePaymentState(pricing.finalAmount, nextPaidRaw);
    if (payment.error) {
      return res.status(400).json({ error: payment.error });
    }

    const driverLink = reqDriver || {
      driverName: existing.driver_name || 'Damru',
      driverUserId: existing.driver_user_id || null,
    };

    const nextCustomerId = customerId !== undefined ? (customerId || null) : existing.customer_id;
    const nextTripTime = tripTime !== undefined ? (tripTime ? String(tripTime).trim() : null) : existing.trip_time;
    const nextMethod = paymentMethod !== undefined ? (paymentMethod ? String(paymentMethod).trim() : null) : existing.payment_method;
    const nextNotes = notes !== undefined ? (notes ? String(notes).trim() : null) : existing.notes;
    const nowIso = new Date().toISOString();

    const updatedPayload = await db.withTransaction(async (tx) => {
      await tx.run(
        `UPDATE trips SET
          customer_name = ?, customer_id = ?, season_id = ?, vehicle_id = ?, vehicle_name = ?, vehicle_type = ?,
          driver_name = ?, driver_user_id = ?, trip_date = ?, trip_time = ?, from_location = ?, to_location = ?,
          passenger_count = ?, pricing_type = ?, distance_km = ?, rate_per_km = ?,
          calculated_amount = ?, final_amount = ?, amount_paid = ?, remaining_balance = ?,
          payment_status = ?, payment_method = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          nextCustomerName,
          nextCustomerId,
          nextSeasonId,
          vehicle.id,
          vehicle.name,
          vehicle.vehicle_type,
          driverLink.driverName,
          driverLink.driverUserId,
          nextTripDate,
          nextTripTime,
          nextFrom,
          nextTo,
          parsedPassengers,
          pricing.pricingType,
          pricing.distanceKm,
          pricing.ratePerKm,
          pricing.calculatedAmount,
          payment.finalAmount,
          payment.amountPaid,
          payment.remainingBalance,
          payment.paymentStatus,
          nextMethod,
          nextNotes,
          id,
        ]
      );

      const paidDelta = round2(payment.amountPaid - Number(existing.amount_paid || 0));
      if (paidDelta > 0) {
        await tx.run(
          `INSERT INTO trip_payments (id, trip_id, amount, payment_method, payment_date, notes, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            genId('tpay'),
            id,
            paidDelta,
            nextMethod || 'Cash',
            nowIso.split('T')[0],
            'Payment updated on trip edit',
            req.user.id,
          ]
        );
      }

      await writeAuditLog(
        tx,
        req,
        'UPDATE_TRIP',
        'trips',
        id,
        `Updated trip ${existing.bill_number} for ${nextCustomerName}: INR ${payment.finalAmount} (${payment.paymentStatus})`
      );

      const payments =
        payment.amountPaid > 0
          ? await tx.query('SELECT * FROM trip_payments WHERE trip_id = ? ORDER BY created_at DESC', [id])
          : [];

      const seasonName =
        nextSeasonId === null
          ? null
          : reqSeason
          ? reqSeason.name
          : (await tx.get('SELECT name FROM seasons WHERE id = ?', [nextSeasonId]))?.name || null;

      return {
        trip: {
          ...existing,
          customer_name: nextCustomerName,
          customer_id: nextCustomerId,
          season_id: nextSeasonId,
          season_name: seasonName,
          vehicle_id: vehicle.id,
          vehicle_name: vehicle.name,
          vehicle_type: vehicle.vehicle_type,
          visual_key: vehicle.visual_key,
          registration_no: vehicle.registration_no,
          default_capacity: vehicle.default_capacity,
          driver_name: driverLink.driverName,
          driver_user_id: driverLink.driverUserId,
          driver_full_name: driverLink.driverName,
          trip_date: nextTripDate,
          trip_time: nextTripTime,
          from_location: nextFrom,
          to_location: nextTo,
          passenger_count: parsedPassengers,
          pricing_type: pricing.pricingType,
          distance_km: pricing.distanceKm,
          rate_per_km: pricing.ratePerKm,
          calculated_amount: pricing.calculatedAmount,
          final_amount: payment.finalAmount,
          amount_paid: payment.amountPaid,
          remaining_balance: payment.remainingBalance,
          payment_status: payment.paymentStatus,
          payment_method: nextMethod,
          notes: nextNotes,
          updated_at: nowIso,
        },
        payments,
      };
    });

    res.json(updatedPayload);
  } catch (err) {
    handleControllerError(req, res, err, 'Update vehicle trip');
  }
};

exports.generateTripBill = async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await db.get(
      `SELECT t.*, v.visual_key, v.registration_no, v.default_capacity
       FROM trips t LEFT JOIN vehicles v ON t.vehicle_id = v.id
       WHERE t.id = ?`,
      [id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Trip not found.' });
    }

    if (Number(existing.bill_generated) === 1) {
      const payments = await db.query('SELECT * FROM trip_payments WHERE trip_id = ? ORDER BY created_at DESC', [id]);
      return res.json({ trip: existing, payments, alreadyGenerated: true });
    }

    const generatedAt = new Date().toISOString();
    await db.run(
      'UPDATE trips SET bill_generated = 1, bill_generated_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [generatedAt, id]
    );

    await writeAuditLog(
      db,
      req,
      'GENERATE_TRIP_BILL',
      'trips',
      id,
      `Generated bill ${existing.bill_number} for ${existing.customer_name} (INR ${existing.final_amount})`
    );

    const trip = await db.get(
      `SELECT t.*, v.visual_key, v.registration_no, v.default_capacity
       FROM trips t LEFT JOIN vehicles v ON t.vehicle_id = v.id
       WHERE t.id = ?`,
      [id]
    );
    const payments = await db.query('SELECT * FROM trip_payments WHERE trip_id = ? ORDER BY created_at DESC', [id]);
    res.json({ trip, payments, alreadyGenerated: false });
  } catch (err) {
    handleControllerError(req, res, err, 'Generate trip bill');
  }
};

exports.recordTripPayment = async (req, res) => {
  const { id } = req.params;
  const { amount, paymentMethod, paymentDate, notes } = req.body;

  const numericAmount = round2(amount);
  if (Number.isNaN(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
  }

  try {
    const existing = await db.get('SELECT * FROM trips WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Trip not found.' });
    }

    const nextPaid = round2(Number(existing.amount_paid || 0) + numericAmount);
    const paymentState = computePaymentState(existing.final_amount, nextPaid);
    if (paymentState.error) {
      return res.status(400).json({ error: `Payment exceeds remaining balance (₹${existing.remaining_balance}).` });
    }

    const payDate = paymentDate || new Date().toISOString().split('T')[0];
    const method = paymentMethod ? String(paymentMethod).trim() : (existing.payment_method || 'Cash');

    const result = await db.withTransaction(async (tx) => {
      await tx.run(
        `INSERT INTO trip_payments (id, trip_id, amount, payment_method, payment_date, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [genId('tpay'), id, numericAmount, method, payDate, notes ? String(notes).trim() : '', req.user.id]
      );

      await tx.run(
        `UPDATE trips SET
          amount_paid = ?, remaining_balance = ?, payment_status = ?, payment_method = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [paymentState.amountPaid, paymentState.remainingBalance, paymentState.paymentStatus, method, id]
      );

      await writeAuditLog(
        tx,
        req,
        'RECORD_TRIP_PAYMENT',
        'trip_payments',
        id,
        `Recorded payment INR ${numericAmount} (${method}) on trip ${existing.bill_number}; status -> ${paymentState.paymentStatus}`
      );

      const trip = await tx.get(
        `SELECT t.*, v.visual_key, v.registration_no, v.default_capacity
         FROM trips t LEFT JOIN vehicles v ON t.vehicle_id = v.id
         WHERE t.id = ?`,
        [id]
      );
      const payments = await tx.query('SELECT * FROM trip_payments WHERE trip_id = ? ORDER BY created_at DESC', [id]);
      return { trip, payments };
    });

    res.status(201).json(result);
  } catch (err) {
    handleControllerError(req, res, err, 'Record trip payment');
  }
};

exports.deleteTrip = async (req, res) => {
  const { id } = req.params;
  if (!['Owner', 'Co-Owner', 'Manager'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Unauthorized: Only Managers and Owners can delete trips.' });
  }

  try {
    const existing = await db.get('SELECT * FROM trips WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Trip not found.' });
    }

    await db.run('DELETE FROM trips WHERE id = ?', [id]);
    await writeAuditLog(
      db,
      req,
      'DELETE_TRIP',
      'trips',
      id,
      `Deleted trip ${existing.bill_number} for ${existing.customer_name} (INR ${existing.final_amount})`
    );

    res.json({ message: 'Trip deleted successfully', id });
  } catch (err) {
    handleControllerError(req, res, err, 'Delete vehicle trip');
  }
};

// ─── GEO & ROUTE DISTANCE HELPERS (OPTIONAL ASSIST) ───────────────────────────

const geocodeCache = new Map();
const GEO_HEADERS = {
  'User-Agent': 'MSBT-ERP-VehicleModule/1.0 (https://localhost)',
  Accept: 'application/json',
};

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const GEO_TIMEOUT_MS = 2600;
const OSRM_TIMEOUT_MS = 3200;

async function fetchNominatimOne(q, withIndiaBias = true, timeoutMs = GEO_TIMEOUT_MS) {
  try {
    const url =
      `https://nominatim.openstreetmap.org/search?format=json&limit=1` +
      (withIndiaBias ? '&countrycodes=in' : '') +
      `&q=${encodeURIComponent(q)}`;
    const response = await fetch(url, {
      headers: GEO_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const lat = Number(rows[0].lat);
    const lon = Number(rows[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, label: rows[0].display_name || q };
  } catch (_) {
    return null;
  }
}

async function fetchPhotonCandidates(q, limit = 5, timeoutMs = GEO_TIMEOUT_MS) {
  try {
    const url = `https://photon.komoot.io/api/?limit=${limit}&lat=20.2&lon=84.4&q=${encodeURIComponent(q)}`;
    const response = await fetch(url, {
      headers: GEO_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return [];
    const data = await response.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    return features
      .filter((f) => {
        const cc = f?.properties?.countrycode;
        return !cc || cc === 'IN';
      })
      .map((f) => {
        const props = f.properties || {};
        const coords = f.geometry?.coordinates || [];
        const lon = Number(coords[0]);
        const lat = Number(coords[1]);
        const parts = [props.name, props.district || props.county, props.state].filter(Boolean);
        return {
          lat,
          lon,
          label: parts.join(', ') || q,
          name: props.name || '',
          state: props.state || '',
          district: props.district || props.county || '',
        };
      })
      .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));
  } catch (_) {
    return [];
  }
}

async function fetchOpenMeteoMatch(placeName, regionHint = '', timeoutMs = GEO_TIMEOUT_MS) {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=${encodeURIComponent(placeName)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return null;
    const data = await response.json();
    const results = (Array.isArray(data?.results) ? data.results : []).filter(
      (r) => r.country_code === 'IN'
    );
    if (results.length === 0) return null;

    let match = null;
    if (regionHint) {
      const hint = regionHint.toLowerCase();
      match = results.find(
        (r) =>
          String(r.admin1 || '').toLowerCase().includes(hint) ||
          String(r.admin2 || '').toLowerCase().includes(hint)
      );
    } else {
      match =
        results.find((r) => String(r.admin1 || '').toLowerCase().includes('odisha')) ||
        results[0];
    }

    if (!match) return null;
    return {
      lat: Number(match.latitude),
      lon: Number(match.longitude),
      label: [match.name, match.admin2, match.admin1].filter(Boolean).join(', '),
    };
  } catch (_) {
    return null;
  }
}

async function geocodePlace(query) {
  const clean = String(query || '').trim();
  if (!clean) return null;
  const cacheKey = clean.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  const primary = parts[0] || clean;
  const regionHint = parts.slice(1).join(', ');
  const hasOdisha = clean.toLowerCase().includes('odisha');
  const odishaQuery = hasOdisha ? clean : `${clean}, Odisha`;

  // Wave 1: query Nominatim, Photon, and Open-Meteo concurrently so slow/rate-limited providers don't stack
  const [nominatimExact, photonOdisha, photonExact, meteoDirect] = await Promise.all([
    fetchNominatimOne(clean, true, GEO_TIMEOUT_MS),
    fetchPhotonCandidates(odishaQuery, 1, GEO_TIMEOUT_MS),
    hasOdisha ? Promise.resolve([]) : fetchPhotonCandidates(clean, 1, GEO_TIMEOUT_MS),
    fetchOpenMeteoMatch(primary, regionHint, GEO_TIMEOUT_MS),
  ]);

  let resolved =
    nominatimExact ||
    photonOdisha[0] ||
    photonExact[0] ||
    meteoDirect ||
    null;

  // Wave 2: district/state fallback or global lookup only if Wave 1 returned nothing
  if (!resolved) {
    if (parts.length > 1) {
      const regionQuery = parts.slice(1).join(', ');
      const [regNom, regPhoton, regMeteo] = await Promise.all([
        fetchNominatimOne(`${regionQuery}, Odisha, India`, true, 2200),
        fetchPhotonCandidates(`${regionQuery}, Odisha`, 1, 2200),
        fetchOpenMeteoMatch(regionQuery, '', 2200),
      ]);
      const regionMatch = regNom || regPhoton[0] || regMeteo;
      if (regionMatch) {
        resolved = {
          ...regionMatch,
          approximate: true,
          matchedFallback: regionQuery,
        };
      }
    } else if (!hasOdisha) {
      const [odishaNom, globalNom] = await Promise.all([
        fetchNominatimOne(`${clean}, Odisha, India`, true, 2200),
        fetchNominatimOne(clean, false, 2200),
      ]);
      resolved = odishaNom || globalNom || null;
    } else {
      resolved = await fetchNominatimOne(clean, false, 2200);
    }
  }

  if (resolved) {
    if (geocodeCache.size >= 200) {
      const oldest = geocodeCache.keys().next().value;
      geocodeCache.delete(oldest);
    }
    geocodeCache.set(cacheKey, resolved);
  }
  return resolved;
}

exports.searchPlaces = async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    return res.json([]);
  }
  const candidates = await fetchPhotonCandidates(q, 5, 2500);
  res.json(candidates);
};

function getClientIpFromReq(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  const raw = forwarded || realIp || req.ip || '';
  const cleaned = raw.replace(/^::ffff:/i, '');
  if (
    !cleaned ||
    cleaned === '::1' ||
    cleaned === '127.0.0.1' ||
    cleaned.startsWith('10.') ||
    cleaned.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(cleaned)
  ) {
    return '';
  }
  return cleaned;
}

exports.getApproxLocation = async (req, res) => {
  const ip = getClientIpFromReq(req);
  const ipWhoUrl = ip ? `https://ipwho.is/${encodeURIComponent(ip)}` : 'https://ipwho.is/';
  const ipApiUrl = ip ? `https://ipapi.co/${encodeURIComponent(ip)}/json/` : 'https://ipapi.co/json/';

  try {
    const [whoRes, apiRes] = await Promise.all([
      fetch(ipWhoUrl, { headers: GEO_HEADERS, signal: AbortSignal.timeout(2400) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(ipApiUrl, { headers: GEO_HEADERS, signal: AbortSignal.timeout(2400) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    if (whoRes && whoRes.success !== false && Number.isFinite(Number(whoRes.latitude)) && Number.isFinite(Number(whoRes.longitude))) {
      const label = [whoRes.city, whoRes.region].filter(Boolean).join(', ') || 'Current Network Area';
      return res.json({
        lat: Number(whoRes.latitude),
        lon: Number(whoRes.longitude),
        label,
        source: 'network_approx',
        approximate: true,
      });
    }

    if (apiRes && !apiRes.error && Number.isFinite(Number(apiRes.latitude)) && Number.isFinite(Number(apiRes.longitude))) {
      const label = [apiRes.city, apiRes.region].filter(Boolean).join(', ') || 'Current Network Area';
      return res.json({
        lat: Number(apiRes.latitude),
        lon: Number(apiRes.longitude),
        label,
        source: 'network_approx',
        approximate: true,
      });
    }

    res.status(503).json({ error: 'Unable to detect network location. Please enter From location manually.' });
  } catch (_) {
    res.status(503).json({ error: 'Unable to detect network location. Please enter From location manually.' });
  }
};

exports.reverseGeocode = async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }

  const fallbackLabel = `Current Location (${lat.toFixed(4)}, ${lon.toFixed(4)})`;

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=14&addressdetails=1`;
    const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;

    const [nomData, photonData] = await Promise.all([
      fetch(nomUrl, { headers: GEO_HEADERS, signal: AbortSignal.timeout(2600) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(photonUrl, { headers: GEO_HEADERS, signal: AbortSignal.timeout(2600) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    if (nomData?.address || nomData?.display_name) {
      const addr = nomData.address || {};
      const primary =
        addr.village ||
        addr.town ||
        addr.city ||
        addr.suburb ||
        addr.municipality ||
        addr.county ||
        addr.state_district;
      const secondary = addr.state_district !== primary ? (addr.state_district || addr.state) : addr.state;
      const concise = [primary, secondary].filter(Boolean).join(', ');
      const label = concise || nomData?.display_name?.split(',').slice(0, 2).join(',').trim() || fallbackLabel;
      return res.json({ label, lat, lon, source: 'nominatim' });
    }

    const pProps = photonData?.features?.[0]?.properties;
    if (pProps) {
      const concise = [pProps.name || pProps.city || pProps.town, pProps.district || pProps.county || pProps.state]
        .filter(Boolean)
        .join(', ');
      if (concise) {
        return res.json({ label: concise, lat, lon, source: 'photon' });
      }
    }

    res.json({ label: fallbackLabel, lat, lon, source: 'coordinates' });
  } catch (_) {
    res.json({ label: fallbackLabel, lat, lon, source: 'coordinates' });
  }
};

exports.estimateDistance = async (req, res) => {
  const { from, to, fromLat, fromLon, toLat, toLon, roundTrip } = req.query;
  const isRoundTrip = roundTrip === 'true' || roundTrip === '1';

  const hasFromCoords = fromLat !== undefined && fromLon !== undefined && fromLat !== '' && fromLon !== '';
  const hasToCoords = toLat !== undefined && toLon !== undefined && toLat !== '' && toLon !== '';

  if (!hasFromCoords && (!from || !String(from).trim())) {
    return res.status(400).json({ error: 'Starting location (From) is required to calculate distance.' });
  }
  if (!hasToCoords && (!to || !String(to).trim())) {
    return res.status(400).json({ error: 'Destination (To) is required to calculate distance.' });
  }

  try {
    let presetOrigin = null;
    if (hasFromCoords) {
      const lat = Number(fromLat);
      const lon = Number(fromLon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        presetOrigin = { lat, lon, label: String(from || 'Current Location').trim() };
      }
    }

    let presetDest = null;
    if (hasToCoords) {
      const lat = Number(toLat);
      const lon = Number(toLon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        presetDest = { lat, lon, label: String(to || 'Destination').trim() };
      }
    }

    const [origin, destination] = await Promise.all([
      presetOrigin ? Promise.resolve(presetOrigin) : geocodePlace(from),
      presetDest ? Promise.resolve(presetDest) : geocodePlace(to),
    ]);

    if (!origin) {
      return res.status(404).json({ error: `Could not locate "${String(from).trim()}". Pick a suggestion or enter distance manually.` });
    }
    if (!destination) {
      return res.status(404).json({ error: `Could not locate "${String(to).trim()}". Pick a suggestion or enter distance manually.` });
    }

    let oneWayKm = null;
    let durationMins = null;
    let source = 'osrm_driving';

    try {
      const routeUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=false`;
      const routeRes = await fetch(routeUrl, {
        headers: GEO_HEADERS,
        signal: AbortSignal.timeout(OSRM_TIMEOUT_MS),
      });
      if (routeRes.ok) {
        const routeData = await routeRes.json();
        const best = routeData?.routes?.[0];
        if (best && Number.isFinite(best.distance)) {
          oneWayKm = Math.round((best.distance / 1000) * 10) / 10;
          durationMins = Number.isFinite(best.duration) ? Math.round(best.duration / 60) : null;
        }
      }
    } catch (_) {
      // Fallback below
    }

    if (oneWayKm === null) {
      const straightKm = haversineKm(origin.lat, origin.lon, destination.lat, destination.lon);
      oneWayKm = Math.round(straightKm * 1.25 * 10) / 10;
      durationMins = Math.max(1, Math.round((oneWayKm / 40) * 60));
      source = 'estimated_road';
    }

    const distanceKm = isRoundTrip ? Math.round(oneWayKm * 2 * 10) / 10 : oneWayKm;
    const totalDurationMins = durationMins !== null ? (isRoundTrip ? durationMins * 2 : durationMins) : null;

    res.json({
      oneWayKm,
      distanceKm,
      durationMins: totalDurationMins,
      roundTrip: isRoundTrip,
      originLabel: origin.label,
      destinationLabel: destination.label,
      originCoords: { lat: origin.lat, lon: origin.lon },
      destCoords: { lat: destination.lat, lon: destination.lon },
      approximate: Boolean(origin.approximate || destination.approximate),
      fallbackNote: destination.approximate
        ? `Routed to ${destination.matchedFallback} center (exact place not mapped)`
        : origin.approximate
        ? `Routed from ${origin.matchedFallback} center (exact place not mapped)`
        : null,
      source,
    });
  } catch (err) {
    res.status(502).json({
      error: 'Distance service temporarily unavailable. Please enter distance manually.',
      details: err.message,
    });
  }
};

// ─── CROSS-MODULE STATS (STAFF DRIVERS & PERIOD ROLLUPS) ──────────────────────

exports.getDriverStats = async (req, res) => {
  try {
    const rows = await db.query(
      `SELECT
        t.driver_user_id,
        t.driver_name,
        COUNT(*) as trip_count,
        COALESCE(SUM(t.final_amount), 0) as total_revenue,
        COALESCE(SUM(t.amount_paid), 0) as total_collected,
        COALESCE(SUM(t.remaining_balance), 0) as pending_balance,
        MAX(t.trip_date) as last_trip_date
       FROM trips t
       GROUP BY t.driver_user_id, t.driver_name
       ORDER BY trip_count DESC, total_revenue DESC`
    );

    const assignedVehicles = await db.query(
      `SELECT id, name, vehicle_type, visual_key, default_driver, default_driver_user_id
       FROM vehicles WHERE status = 'active'`
    );

    res.json({
      drivers: rows.map((r) => ({
        driverUserId: r.driver_user_id || null,
        driverName: r.driver_name,
        tripCount: Number(r.trip_count) || 0,
        totalRevenue: round2(r.total_revenue),
        totalCollected: round2(r.total_collected),
        pendingBalance: round2(r.pending_balance),
        lastTripDate: r.last_trip_date || null,
      })),
      assignedVehicles,
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch driver trip stats');
  }
};

exports.getPeriodStats = async (req, res) => {
  try {
    const monthly = await db.query(
      `SELECT
        strftime('%Y-%m', trip_date) as period,
        COUNT(*) as trip_count,
        COALESCE(SUM(final_amount), 0) as revenue,
        COALESCE(SUM(amount_paid), 0) as collected,
        COALESCE(SUM(remaining_balance), 0) as pending,
        COALESCE(SUM(COALESCE(distance_km, 0)), 0) as distance_km
       FROM trips
       GROUP BY period
       ORDER BY period DESC`
    );

    const yearly = await db.query(
      `SELECT
        strftime('%Y', trip_date) as period,
        COUNT(*) as trip_count,
        COALESCE(SUM(final_amount), 0) as revenue,
        COALESCE(SUM(amount_paid), 0) as collected,
        COALESCE(SUM(remaining_balance), 0) as pending,
        COALESCE(SUM(COALESCE(distance_km, 0)), 0) as distance_km
       FROM trips
       GROUP BY period
       ORDER BY period DESC`
    );

    res.json({
      monthly: monthly.map((m) => ({
        period: m.period,
        tripCount: Number(m.trip_count) || 0,
        revenue: round2(m.revenue),
        collected: round2(m.collected),
        pending: round2(m.pending),
        distanceKm: round2(m.distance_km),
      })),
      yearly: yearly.map((y) => ({
        period: y.period,
        tripCount: Number(y.trip_count) || 0,
        revenue: round2(y.revenue),
        collected: round2(y.collected),
        pending: round2(y.pending),
        distanceKm: round2(y.distance_km),
      })),
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch vehicle period stats');
  }
};
