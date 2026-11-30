const db = require('../config/db');
const { handleControllerError } = require('../utils/errorHandler');

const genId = (prefix = 'id') => `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

exports.createSeason = async (req, res) => {
  const { name, startDate, endDate } = req.body;
  if (!name || !startDate) {
    return res.status(400).json({ error: 'Season name and start date are required' });
  }

  const id = genId('season');
  try {
    // Check if there are other Active seasons. If there is, we don't automatically close them, 
    // but the system will allow multiple active seasons or we warn them. We will set status to 'Active'.
    await db.run(
      'INSERT INTO seasons (id, name, start_date, end_date, status, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [id, name, startDate, endDate || null, 'Active', req.user.id]
    );

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'CREATE_SEASON', 'seasons', id, `Created season: ${name}`, req.ip]
    );

    res.status(201).json({ id, name, startDate, endDate, status: 'Active' });
  } catch (err) {
    handleControllerError(req, res, err, 'Create season');
  }
};

exports.getAllSeasons = async (req, res) => {
  try {
    const [seasons, entryAggs, paymentAggs, tripAggs] = await Promise.all([
      db.query('SELECT * FROM seasons ORDER BY created_at DESC'),
      db.query('SELECT season_id, COALESCE(SUM(total_amount), 0) as total FROM entries WHERE season_id IS NOT NULL GROUP BY season_id'),
      db.query('SELECT season_id, COALESCE(SUM(amount), 0) as total FROM payments WHERE season_id IS NOT NULL GROUP BY season_id'),
      db.query('SELECT season_id, COUNT(*) as trip_count, COALESCE(SUM(final_amount), 0) as rev, COALESCE(SUM(amount_paid), 0) as col, COALESCE(SUM(remaining_balance), 0) as rem FROM trips WHERE season_id IS NOT NULL GROUP BY season_id').catch(() => []),
    ]);

    const entryMap = new Map(entryAggs.map((r) => [r.season_id, Number(r.total) || 0]));
    const payMap = new Map(paymentAggs.map((r) => [r.season_id, Number(r.total) || 0]));
    const tripMap = new Map(tripAggs.map((r) => [r.season_id, r]));

    const detailedSeasons = seasons.map((s) => {
      const revenue = entryMap.get(s.id) || 0;
      const payments = payMap.get(s.id) || 0;
      const t = tripMap.get(s.id);
      return {
        ...s,
        revenue,
        payments,
        outstanding: revenue - payments,
        vehicleTrips: t
          ? {
              count: Number(t.trip_count) || 0,
              revenue: Number(t.rev) || 0,
              collected: Number(t.col) || 0,
              outstanding: Number(t.rem) || 0,
            }
          : { count: 0, revenue: 0, collected: 0, outstanding: 0 },
      };
    });

    res.json(detailedSeasons);
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch seasons');
  }
};

exports.getPeriodSummary = async (req, res) => {
  try {
    const [entryMonths, payMonths, tripMonths, entryYears, payYears, tripYears] = await Promise.all([
      db.query("SELECT strftime('%Y-%m', entry_date) as period, COALESCE(SUM(total_amount),0) as total, COUNT(*) as count FROM entries GROUP BY period"),
      db.query("SELECT strftime('%Y-%m', payment_date) as period, COALESCE(SUM(amount),0) as total FROM payments GROUP BY period"),
      db.query("SELECT strftime('%Y-%m', trip_date) as period, COUNT(*) as trip_count, COALESCE(SUM(final_amount),0) as rev, COALESCE(SUM(amount_paid),0) as col, COALESCE(SUM(remaining_balance),0) as rem FROM trips GROUP BY period").catch(() => []),
      db.query("SELECT strftime('%Y', entry_date) as period, COALESCE(SUM(total_amount),0) as total, COUNT(*) as count FROM entries GROUP BY period"),
      db.query("SELECT strftime('%Y', payment_date) as period, COALESCE(SUM(amount),0) as total FROM payments GROUP BY period"),
      db.query("SELECT strftime('%Y', trip_date) as period, COUNT(*) as trip_count, COALESCE(SUM(final_amount),0) as rev, COALESCE(SUM(amount_paid),0) as col, COALESCE(SUM(remaining_balance),0) as rem FROM trips GROUP BY period").catch(() => []),
    ]);

    const mergePeriods = (entriesArr, payArr, tripsArr) => {
      const map = new Map();
      const touch = (p) => {
        if (!p) return null;
        if (!map.has(p)) {
          map.set(p, {
            period: p,
            entryRevenue: 0,
            entryCount: 0,
            entryPayments: 0,
            tripCount: 0,
            vehicleRevenue: 0,
            vehicleCollected: 0,
            vehicleOutstanding: 0,
          });
        }
        return map.get(p);
      };
      entriesArr.forEach((r) => {
        const item = touch(r.period);
        if (item) {
          item.entryRevenue = Number(r.total) || 0;
          item.entryCount = Number(r.count) || 0;
        }
      });
      payArr.forEach((r) => {
        const item = touch(r.period);
        if (item) item.entryPayments = Number(r.total) || 0;
      });
      tripsArr.forEach((r) => {
        const item = touch(r.period);
        if (item) {
          item.tripCount = Number(r.trip_count) || 0;
          item.vehicleRevenue = Number(r.rev) || 0;
          item.vehicleCollected = Number(r.col) || 0;
          item.vehicleOutstanding = Number(r.rem) || 0;
        }
      });
      return Array.from(map.values())
        .map((row) => ({
          ...row,
          entryOutstanding: Math.max(0, row.entryRevenue - row.entryPayments),
          totalRevenue: row.entryRevenue + row.vehicleRevenue,
          totalCollected: row.entryPayments + row.vehicleCollected,
          totalOutstanding: Math.max(0, row.entryRevenue - row.entryPayments) + row.vehicleOutstanding,
        }))
        .sort((a, b) => String(b.period).localeCompare(String(a.period)));
    };

    res.json({
      monthly: mergePeriods(entryMonths, payMonths, tripMonths),
      yearly: mergePeriods(entryYears, payYears, tripYears),
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Fetch monthly and yearly summaries');
  }
};

exports.updateSeasonStatus = async (req, res) => {
  const { id } = req.params;
  const { status, endDate } = req.body; // Status can be 'Active', 'Closed', 'Archived'

  if (!status) {
    return res.status(400).json({ error: 'Status is required' });
  }

  try {
    const existing = await db.get('SELECT * FROM seasons WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Season not found' });
    }

    const finalEndDate = endDate || (status === 'Closed' ? new Date().toISOString().split('T')[0] : existing.end_date);

    await db.run(
      'UPDATE seasons SET status = ?, end_date = ? WHERE id = ?',
      [status, finalEndDate, id]
    );

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'UPDATE_SEASON_STATUS', 'seasons', id, `Updated season status of '${existing.name}' to ${status}`, req.ip]
    );

    res.json({ id, name: existing.name, status, endDate: finalEndDate });
  } catch (err) {
    handleControllerError(req, res, err, 'Update season status');
  }
};

exports.deleteSeason = async (req, res) => {
  const { id } = req.params;

  try {
    const existing = await db.get('SELECT * FROM seasons WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Season not found' });
    }

    // Begin transaction for safety, though node-sqlite3 handles sequential execution
    await db.run('BEGIN TRANSACTION');

    // Preserve vehicle trips while detaching deleted season_id
    await db.run('UPDATE trips SET season_id = NULL WHERE season_id = ?', [id]).catch(() => {});

    // Delete related entries and payments
    await db.run('DELETE FROM payments WHERE season_id = ?', [id]);
    await db.run('DELETE FROM entries WHERE season_id = ?', [id]);
    
    // Delete the season itself
    await db.run('DELETE FROM seasons WHERE id = ?', [id]);

    // Audit log
    await db.run(
      'INSERT INTO audit_logs (id, user_id, action, target_table, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [genId('audit'), req.user.id, 'DELETE_SEASON', 'seasons', id, `Deleted season '${existing.name}' and all its associated entries and payments.`, req.ip]
    );

    await db.run('COMMIT');

    res.json({ message: 'Season and all associated data deleted successfully' });
  } catch (err) {
    await db.run('ROLLBACK').catch(() => {});
    handleControllerError(req, res, err, 'Delete season');
  }
};
