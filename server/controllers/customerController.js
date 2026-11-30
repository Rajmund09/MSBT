const db = require('../config/db');
const { handleControllerError } = require('../utils/errorHandler');

// Helper to generate a random ID
const genId = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

exports.createCustomer = async (req, res) => {
  const { name, phone, village, address, notes } = req.body;
  if (!name || !village) {
    return res.status(400).json({ error: 'Name and village are required' });
  }

  const id = genId('cust');
  try {
    await db.run(
      'INSERT INTO customers (id, name, phone, village, address, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, phone || '', village, address || '', notes || '', 'active']
    );

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'CREATE_CUSTOMER', 'customers', id, `Created customer ${name}`, req.ip]
    );

    res.status(201).json({ id, name, phone, village, address, notes, status: 'active' });
  } catch (err) {
    handleControllerError(req, res, err, 'Create customer record');
  }
};

exports.getAllCustomers = async (req, res) => {
  const { seasonId } = req.query;
  try {
    const entryQuery = seasonId
      ? db.query(`
          SELECT 
            customer_id,
            SUM(total_amount) as total_revenue,
            SUM(CASE WHEN entry_type = 'Trip' THEN quantity ELSE 0 END) as total_trips,
            SUM(CASE WHEN entry_type = 'Minute' THEN quantity ELSE 0 END) as total_minutes,
            SUM(CASE WHEN entry_type = 'Hour' THEN quantity ELSE 0 END) as total_hours,
            SUM(CASE WHEN entry_type = 'Trade' THEN quantity ELSE 0 END) as total_trades
          FROM entries 
          WHERE season_id = ?
          GROUP BY customer_id
        `, [seasonId])
      : db.query(`
          SELECT 
            customer_id,
            SUM(total_amount) as total_revenue,
            SUM(CASE WHEN entry_type = 'Trip' THEN quantity ELSE 0 END) as total_trips,
            SUM(CASE WHEN entry_type = 'Minute' THEN quantity ELSE 0 END) as total_minutes,
            SUM(CASE WHEN entry_type = 'Hour' THEN quantity ELSE 0 END) as total_hours,
            SUM(CASE WHEN entry_type = 'Trade' THEN quantity ELSE 0 END) as total_trades
          FROM entries 
          GROUP BY customer_id
        `);

    const paymentQuery = seasonId
      ? db.query(`SELECT customer_id, SUM(amount) as total_paid FROM payments WHERE season_id = ? GROUP BY customer_id`, [seasonId])
      : db.query(`SELECT customer_id, SUM(amount) as total_paid FROM payments GROUP BY customer_id`);

    const vehicleTripQuery = (seasonId
      ? db.query(`
          SELECT customer_id, COUNT(*) as trip_count,
            COALESCE(SUM(final_amount), 0) as vehicle_revenue,
            COALESCE(SUM(amount_paid), 0) as vehicle_paid,
            COALESCE(SUM(remaining_balance), 0) as vehicle_outstanding
          FROM trips WHERE customer_id IS NOT NULL AND season_id = ? GROUP BY customer_id
        `, [seasonId])
      : db.query(`
          SELECT customer_id, COUNT(*) as trip_count,
            COALESCE(SUM(final_amount), 0) as vehicle_revenue,
            COALESCE(SUM(amount_paid), 0) as vehicle_paid,
            COALESCE(SUM(remaining_balance), 0) as vehicle_outstanding
          FROM trips WHERE customer_id IS NOT NULL GROUP BY customer_id
        `)).catch(() => []);

    const [customers, entrySums, paymentSums, customerSeasons, lastEdits, vehicleTripSums] = await Promise.all([
      db.query('SELECT * FROM customers ORDER BY name ASC'),
      entryQuery,
      paymentQuery,
      db.query(`
        SELECT DISTINCT ep.customer_id, s.name as season_name
        FROM (
          SELECT customer_id, season_id FROM entries
          UNION
          SELECT customer_id, season_id FROM payments
        ) ep
        JOIN seasons s ON ep.season_id = s.id
      `),
      db.query(`
        SELECT a.target_id as customer_id, u.full_name, u.role
        FROM audit_logs a
        JOIN users u ON a.user_id = u.id
        WHERE a.target_table = 'customers' AND (a.action = 'UPDATE_CUSTOMER' OR a.action = 'CREATE_CUSTOMER')
        ORDER BY a.created_at DESC
      `),
      vehicleTripQuery,
    ]);

    if (customers.length === 0) {
      return res.json([]);
    }

    // Create lookup maps for fast O(1) in-memory resolution
    const entryMap = new Map(entrySums.map(item => [item.customer_id, item]));
    const paymentMap = new Map(paymentSums.map(item => [item.customer_id, item.total_paid]));
    const vehicleTripMap = new Map(vehicleTripSums.map(item => [item.customer_id, item]));
    
    const seasonsMap = new Map();
    customerSeasons.forEach(item => {
      if (!seasonsMap.has(item.customer_id)) {
        seasonsMap.set(item.customer_id, []);
      }
      seasonsMap.get(item.customer_id).push(item.season_name);
    });

    const editMap = new Map();
    lastEdits.forEach(item => {
      if (!editMap.has(item.customer_id)) {
        editMap.set(item.customer_id, `${item.full_name} (${item.role})`);
      }
    });

    // Merge everything in memory
    const detailedCustomers = customers.map(c => {
      const entryData = entryMap.get(c.id) || {};
      const totalRevenue = Number(entryData.total_revenue) || 0;
      const totalPaid = Number(paymentMap.get(c.id)) || 0;
      const outstanding = totalRevenue - totalPaid;

      const vData = vehicleTripMap.get(c.id) || {};
      const vehicleTripsCount = Number(vData.trip_count) || 0;
      const vehicleRevenue = Number(vData.vehicle_revenue) || 0;
      const vehiclePaid = Number(vData.vehicle_paid) || 0;
      const vehicleOutstanding = Number(vData.vehicle_outstanding) || 0;

      const qTrips = Number(entryData.total_trips) || 0;
      const qMinutes = Number(entryData.total_minutes) || 0;
      const qHours = Number(entryData.total_hours) || 0;
      const qTrades = Number(entryData.total_trades) || 0;

      const totalTrips = qTrips;
      const totalMinutes = qMinutes + (qHours * 60);
      const totalTrades = qTrades;

      let facilityDetails = [];
      if (totalTrips > 0) facilityDetails.push(`${totalTrips} Trip(s)`);
      if (totalMinutes > 0) facilityDetails.push(`${totalMinutes} Minute(s)`);
      if (totalTrades > 0) facilityDetails.push(`${totalTrades} Trade(s)`);
      if (vehicleTripsCount > 0) facilityDetails.push(`${vehicleTripsCount} Vehicle Trip(s)`);
      const facilityDetailsStr = facilityDetails.length > 0 ? facilityDetails.join(' | ') : 'None';

      const customerSeasonNames = seasonsMap.get(c.id)?.join(', ') || 'None';
      const lastEditedBy = editMap.get(c.id) || 'System';

      return {
        ...c,
        totalRevenue,
        totalPaid,
        outstanding,
        vehicleTripsCount,
        vehicleRevenue,
        vehiclePaid,
        vehicleOutstanding,
        facilityDetails: facilityDetailsStr,
        lastEditedBy,
        seasonName: customerSeasonNames,
        totalTrips,
        totalMinutes,
        totalTrades
      };
    });

    res.json(detailedCustomers);
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch customer index');
  }
};

exports.getCustomerById = async (req, res) => {
  const { id } = req.params;
  try {
    const [customer, entries, payments, vehicleTrips] = await Promise.all([
      db.get('SELECT * FROM customers WHERE id = ?', [id]),
      db.query(
        'SELECT e.*, s.name as season_name FROM entries e LEFT JOIN seasons s ON e.season_id = s.id WHERE e.customer_id = ? ORDER BY e.entry_date DESC, e.created_at DESC',
        [id]
      ),
      db.query(
        'SELECT p.*, s.name as season_name FROM payments p LEFT JOIN seasons s ON p.season_id = s.id WHERE p.customer_id = ? ORDER BY p.payment_date DESC, p.created_at DESC',
        [id]
      ),
      db.query(
        `SELECT t.*, v.visual_key, s.name as season_name
         FROM trips t
         LEFT JOIN vehicles v ON t.vehicle_id = v.id
         LEFT JOIN seasons s ON t.season_id = s.id
         WHERE t.customer_id = ? OR (t.customer_id IS NULL AND LOWER(TRIM(t.customer_name)) = (SELECT LOWER(TRIM(name)) FROM customers WHERE id = ?))
         ORDER BY t.trip_date DESC, t.created_at DESC`,
        [id, id]
      ).catch(() => []),
    ]);

    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Merge and sort ledger events chronologically
    const ledger = [];
    entries.forEach(e => {
      ledger.push({
        id: e.id,
        date: e.entry_date,
        type: 'debit', // Entry adds to balance
        entryType: e.entry_type,
        description: `${e.entry_type} Entry: ${e.quantity} @ ${e.rate} (${e.description || 'No description'})`,
        amount: e.total_amount,
        seasonName: e.season_name,
        createdAt: e.created_at
      });
    });

    payments.forEach(p => {
      ledger.push({
        id: p.id,
        date: p.payment_date,
        type: 'credit', // Payment reduces balance
        entryType: 'Payment',
        description: `Payment via ${p.payment_mode}${p.reference_no ? ' (Ref: ' + p.reference_no + ')' : ''} - ${p.notes || 'No notes'}`,
        amount: p.amount,
        seasonName: p.season_name,
        createdAt: p.created_at
      });
    });

    // Sort ledger by date desc, then createdAt desc
    ledger.sort((a, b) => {
      const dateDiff = new Date(b.date) - new Date(a.date);
      if (dateDiff !== 0) return dateDiff;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    // Summary calculations
    const totalRevenue = entries.reduce((acc, curr) => acc + (Number(curr.total_amount) || 0), 0);
    const totalPaid = payments.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
    const outstanding = totalRevenue - totalPaid;

    const vehicleSummary = {
      totalTrips: vehicleTrips.length,
      totalRevenue: vehicleTrips.reduce((s, t) => s + (Number(t.final_amount) || 0), 0),
      totalPaid: vehicleTrips.reduce((s, t) => s + (Number(t.amount_paid) || 0), 0),
      outstanding: vehicleTrips.reduce((s, t) => s + (Number(t.remaining_balance) || 0), 0),
    };

    res.json({
      customer,
      summary: {
        totalRevenue,
        totalPaid,
        outstanding
      },
      ledger,
      vehicleTrips,
      vehicleSummary,
    });

  } catch (err) {
    handleControllerError(req, res, err, 'Retrieve customer ledger profiles');
  }
};

exports.updateCustomer = async (req, res) => {
  const { id } = req.params;
  const { name, phone, village, address, notes, status } = req.body;

  if (!name || !village) {
    return res.status(400).json({ error: 'Name and village are required' });
  }

  try {
    const existing = await db.get('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    await db.run(
      'UPDATE customers SET name = ?, phone = ?, village = ?, address = ?, notes = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [name, phone || '', village, address || '', notes || '', status || 'active', id]
    );

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'UPDATE_CUSTOMER', 'customers', id, `Updated customer ${name}`, req.ip]
    );

    res.json({ id, name, phone, village, address, notes, status });
  } catch (err) {
    handleControllerError(req, res, err, 'Update customer details');
  }
};

exports.deleteCustomer = async (req, res) => {
  const { id } = req.params;

  try {
    const existing = await db.get('SELECT * FROM customers WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    // Permanently delete all related records (unlink trips rather than destroying historical vehicle bills)
    await db.run('UPDATE trips SET customer_id = NULL WHERE customer_id = ?', [id]).catch(() => {});
    await db.run('DELETE FROM entries WHERE customer_id = ?', [id]);
    await db.run('DELETE FROM payments WHERE customer_id = ?', [id]);
    await db.run('DELETE FROM customers WHERE id = ?', [id]);

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'DELETE_CUSTOMER', 'customers', id, `Permanently deleted customer ${existing.name} and all related ledger records`, req.ip]
    );

    res.json({ success: true, message: 'Customer permanently deleted' });
  } catch (err) {
    handleControllerError(req, res, err, 'Permanently delete customer');
  }
};
