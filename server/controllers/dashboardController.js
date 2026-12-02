const db = require('../config/db');
const { handleControllerError } = require('../utils/errorHandler');

function buildPeriodWhere({ seasonId, month, year }, dateCol, alias = '') {
  const prefix = alias ? `${alias}.` : '';
  const clauses = [];
  const params = [];

  if (seasonId) {
    clauses.push(`${prefix}season_id = ?`);
    params.push(seasonId);
  }
  if (month && /^\d{4}-\d{2}$/.test(String(month))) {
    clauses.push(`strftime('%Y-%m', ${prefix}${dateCol}) = ?`);
    params.push(String(month));
  } else if (year && /^\d{4}$/.test(String(year))) {
    clauses.push(`strftime('%Y', ${prefix}${dateCol}) = ?`);
    params.push(String(year));
  }

  return {
    where: clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '',
    and: clauses.length > 0 ? ` AND ${clauses.join(' AND ')}` : '',
    params,
  };
}

exports.getDashboardSummary = async (req, res) => {
  const { seasonId, month, year } = req.query;
  try {
    const entryFilter = buildPeriodWhere({ seasonId, month, year }, 'entry_date');
    const payFilter = buildPeriodWhere({ seasonId, month, year }, 'payment_date');
    const tripFilter = buildPeriodWhere({ seasonId, month, year }, 'trip_date');

    // Core metrics
    const revenueRes = await db.get(`SELECT COALESCE(SUM(total_amount),0) as total FROM entries${entryFilter.where}`, entryFilter.params);
    const collectionsRes = await db.get(`SELECT COALESCE(SUM(amount),0) as total FROM payments${payFilter.where}`, payFilter.params);
    const customersCount = await db.get('SELECT COUNT(*) as count FROM customers WHERE status = ?', ['active']);
    const entriesCount = await db.get(`SELECT COUNT(*) as count FROM entries${entryFilter.where}`, entryFilter.params);

    const revenue = Number(revenueRes.total) || 0;
    const collections = Number(collectionsRes.total) || 0;
    const outstanding = revenue - collections;

    // Active Season
    const activeSeason = await db.get("SELECT * FROM seasons WHERE status = 'Active' ORDER BY created_at DESC LIMIT 1");

    // Today metrics
    const today = new Date().toISOString().split('T')[0];
    const todayRevenue = await db.get(
      `SELECT COALESCE(SUM(total_amount),0) as total FROM entries WHERE entry_date = ?${entryFilter.and}`,
      [today, ...entryFilter.params]
    );
    const todayCollections = await db.get(
      `SELECT COALESCE(SUM(amount),0) as total FROM payments WHERE payment_date = ?${payFilter.and}`,
      [today, ...payFilter.params]
    );

    // Entry type breakdown
    const breakdown = await db.query(
      `SELECT entry_type, COALESCE(SUM(total_amount),0) as total, COUNT(*) as count FROM entries${entryFilter.where} GROUP BY entry_type`,
      entryFilter.params
    );

    // Collections trend (last 14 days)
    const collectionsTrend = await db.query(
      `SELECT payment_date as label, COALESCE(SUM(amount),0) as value FROM payments${payFilter.where} GROUP BY payment_date ORDER BY payment_date DESC LIMIT 14`,
      payFilter.params
    );

    // Revenue trend (last 14 days)
    const revenueTrend = await db.query(
      `SELECT entry_date as label, COALESCE(SUM(total_amount),0) as value FROM entries${entryFilter.where} GROUP BY entry_date ORDER BY entry_date DESC LIMIT 14`,
      entryFilter.params
    );

    // Top customers by outstanding
    const topCustomersRaw = await db.query(
      `SELECT * FROM (
        SELECT c.id, c.name, c.phone, c.village, c.status,
          (SELECT COALESCE(SUM(total_amount),0) FROM entries WHERE customer_id = c.id${entryFilter.and}) as revenue,
          (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id = c.id${payFilter.and}) as paid
        FROM customers c
      ) sub WHERE sub.status = 'active'
      ORDER BY (sub.revenue - sub.paid) DESC LIMIT 5`,
      [...entryFilter.params, ...payFilter.params]
    );
    const topOutstandingCustomers = topCustomersRaw.map(tc => {
      const rev = Number(tc.revenue) || 0;
      const pd = Number(tc.paid) || 0;
      return {
        ...tc,
        revenue: rev,
        paid: pd,
        outstanding: rev - pd
      };
    });

    // Recent activity (latest 8 audit log entries)
    const recentActivity = await db.query(
      `SELECT a.*, u.full_name as user_name, u.role as user_role FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id ORDER BY a.created_at DESC LIMIT 8`
    );

    // Vehicle & Trip summary filtered by the active dashboard filter (season / month / year)
    let vehicleSummary = { totalTrips: 0, todayTrips: 0, totalRevenue: 0, totalCollected: 0, pendingPayments: 0, byVehicle: [] };
    try {
      const vehRes = await db.get(
        `SELECT
          COUNT(*) as total_trips,
          SUM(CASE WHEN trip_date = ? THEN 1 ELSE 0 END) as today_trips,
          COALESCE(SUM(final_amount), 0) as total_revenue,
          COALESCE(SUM(amount_paid), 0) as total_collected,
          COALESCE(SUM(remaining_balance), 0) as pending_payments
         FROM trips${tripFilter.where}`,
        [today, ...tripFilter.params]
      );
      const byVehRows = await db.query(
        `SELECT vehicle_id, vehicle_name, COUNT(*) as trips, COALESCE(SUM(final_amount), 0) as revenue
         FROM trips${tripFilter.where}
         GROUP BY vehicle_id, vehicle_name
         ORDER BY trips DESC LIMIT 5`,
        tripFilter.params
      );
      if (vehRes) {
        vehicleSummary = {
          totalTrips: Number(vehRes.total_trips) || 0,
          todayTrips: Number(vehRes.today_trips) || 0,
          totalRevenue: Number(vehRes.total_revenue) || 0,
          totalCollected: Number(vehRes.total_collected) || 0,
          pendingPayments: Number(vehRes.pending_payments) || 0,
          byVehicle: byVehRows.map((v) => ({
            vehicleId: v.vehicle_id,
            vehicleName: v.vehicle_name,
            trips: Number(v.trips) || 0,
            revenue: Number(v.revenue) || 0,
          })),
        };
      }
    } catch (_) {
      // Preserve dashboard availability if migration hasn't run yet
    }

    res.json({
      metrics: {
        totalRevenue: revenue,
        totalCollections: collections,
        outstandingBalance: outstanding,
        customersCount: customersCount.count || 0,
        entriesCount: entriesCount.count || 0,
      },
      today: {
        revenue: Number(todayRevenue.total) || 0,
        collections: Number(todayCollections.total) || 0,
      },
      activeSeason,
      breakdown,
      collectionsTrend: collectionsTrend.reverse(),
      revenueTrend: revenueTrend.reverse(),
      topOutstandingCustomers,
      recentActivity,
      vehicleSummary,
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Aggregate dashboard summary');
  }
};

exports.getAuditLogs = async (req, res) => {
  try {
    if (!['Owner', 'Co-Owner', 'Manager'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Unauthorized: Management roles only' });
    }
    const logs = await db.query(
      `SELECT a.*, u.full_name as user_name, u.role as user_role 
       FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id 
       ORDER BY a.created_at DESC LIMIT 200`
    );
    res.json(logs);
  } catch (err) {
    handleControllerError(req, res, err, 'Retrieve audit logs');
  }
};

exports.getAnalytics = async (req, res) => {
  const { seasonId, month, year } = req.query;
  const entryFilter = buildPeriodWhere({ seasonId, month, year }, 'entry_date');
  const payFilter = buildPeriodWhere({ seasonId, month, year }, 'payment_date');
  const tripFilter = buildPeriodWhere({ seasonId, month, year }, 'trip_date');
  try {
    // Revenue by month
    const revenueByMonth = await db.query(
      `SELECT strftime('%Y-%m', entry_date) as month, COALESCE(SUM(total_amount),0) as value
       FROM entries${entryFilter.where} GROUP BY month ORDER BY month ASC`,
      entryFilter.params
    );

    // Collections by month
    const collectionsByMonth = await db.query(
      `SELECT strftime('%Y-%m', payment_date) as month, COALESCE(SUM(amount),0) as value
       FROM payments${payFilter.where} GROUP BY month ORDER BY month ASC`,
      payFilter.params
    );

    // By entry type
    const byType = await db.query(
      `SELECT entry_type as name, COALESCE(SUM(total_amount),0) as value
       FROM entries${entryFilter.where} GROUP BY entry_type`,
      entryFilter.params
    );

    // Top 10 customers by revenue
    const topCustomers = await db.query(
      `SELECT name, revenue, paid FROM (
         SELECT c.name,
           (SELECT COALESCE(SUM(total_amount),0) FROM entries WHERE customer_id = c.id${entryFilter.and}) as revenue,
           (SELECT COALESCE(SUM(amount),0) FROM payments WHERE customer_id = c.id${payFilter.and}) as paid
         FROM customers c
       ) sub
       ORDER BY sub.revenue DESC LIMIT 10`,
      [...entryFilter.params, ...payFilter.params]
    );

    // Season comparison (entries + payments + optional linked vehicle trips)
    const seasonStats = await db.query(
      `SELECT s.id, s.name, s.status,
         COALESCE((SELECT SUM(total_amount) FROM entries WHERE season_id = s.id),0) as revenue,
         COALESCE((SELECT SUM(amount) FROM payments WHERE season_id = s.id),0) as paid,
         COALESCE((SELECT SUM(final_amount) FROM trips WHERE season_id = s.id),0) as vehicle_revenue
       FROM seasons s ORDER BY s.created_at DESC`
    );

    // Vehicle & Trip Analytics
    let vehicleStats = [];
    let driverStats = [];
    let tripRevenueByMonth = [];
    let tripRevenueByYear = [];
    let tripsByPricingType = [];
    let tripOverview = { totalTrips: 0, revenue: 0, paid: 0, pending: 0, distanceKm: 0 };

    try {
      const tripJoinedFilter = buildPeriodWhere({ seasonId, month, year }, 'trip_date', 't');
      const overviewRow = await db.get(
        `SELECT COUNT(*) as total_trips,
          COALESCE(SUM(final_amount), 0) as revenue,
          COALESCE(SUM(amount_paid), 0) as paid,
          COALESCE(SUM(remaining_balance), 0) as pending,
          COALESCE(SUM(COALESCE(distance_km, 0)), 0) as distance_km
         FROM trips t${tripJoinedFilter.where}`,
        tripJoinedFilter.params
      );
      if (overviewRow) {
        tripOverview = {
          totalTrips: Number(overviewRow.total_trips) || 0,
          revenue: Number(overviewRow.revenue) || 0,
          paid: Number(overviewRow.paid) || 0,
          pending: Number(overviewRow.pending) || 0,
          distanceKm: Math.round((Number(overviewRow.distance_km) || 0) * 10) / 10,
        };
      }

      vehicleStats = (await db.query(
        `SELECT t.vehicle_id as id, t.vehicle_name as name, t.vehicle_type as vehicleType,
          COUNT(*) as trips,
          COALESCE(SUM(t.final_amount), 0) as revenue,
          COALESCE(SUM(t.amount_paid), 0) as paid,
          COALESCE(SUM(t.remaining_balance), 0) as pending,
          COALESCE(SUM(COALESCE(t.distance_km, 0)), 0) as distanceKm
         FROM trips t${tripJoinedFilter.where}
         GROUP BY t.vehicle_id, t.vehicle_name, t.vehicle_type
         ORDER BY revenue DESC`,
        tripJoinedFilter.params
      )).map((r) => ({
        ...r,
        trips: Number(r.trips) || 0,
        revenue: Number(r.revenue) || 0,
        paid: Number(r.paid) || 0,
        pending: Number(r.pending) || 0,
        distanceKm: Math.round((Number(r.distanceKm) || 0) * 10) / 10,
      }));

      driverStats = (await db.query(
        `SELECT t.driver_name as name, t.driver_user_id as userId,
          COUNT(*) as trips,
          COALESCE(SUM(t.final_amount), 0) as revenue,
          COALESCE(SUM(t.amount_paid), 0) as paid
         FROM trips t${tripJoinedFilter.where}
         GROUP BY t.driver_name, t.driver_user_id
         ORDER BY trips DESC, revenue DESC`,
        tripJoinedFilter.params
      )).map((r) => ({
        ...r,
        trips: Number(r.trips) || 0,
        revenue: Number(r.revenue) || 0,
        paid: Number(r.paid) || 0,
      }));

      tripRevenueByMonth = (await db.query(
        `SELECT strftime('%Y-%m', trip_date) as month,
          COUNT(*) as trips,
          COALESCE(SUM(final_amount), 0) as revenue,
          COALESCE(SUM(amount_paid), 0) as paid
         FROM trips${tripFilter.where}
         GROUP BY month ORDER BY month ASC`,
        tripFilter.params
      )).map((r) => ({
        month: r.month,
        trips: Number(r.trips) || 0,
        revenue: Number(r.revenue) || 0,
        paid: Number(r.paid) || 0,
      }));

      tripRevenueByYear = (await db.query(
        `SELECT strftime('%Y', trip_date) as year,
          COUNT(*) as trips,
          COALESCE(SUM(final_amount), 0) as revenue,
          COALESCE(SUM(amount_paid), 0) as paid
         FROM trips${tripFilter.where}
         GROUP BY year ORDER BY year ASC`,
        tripFilter.params
      )).map((r) => ({
        year: r.year,
        trips: Number(r.trips) || 0,
        revenue: Number(r.revenue) || 0,
        paid: Number(r.paid) || 0,
      }));

      tripsByPricingType = (await db.query(
        `SELECT pricing_type as name, COUNT(*) as count, COALESCE(SUM(final_amount), 0) as value
         FROM trips${tripFilter.where}
         GROUP BY pricing_type`,
        tripFilter.params
      )).map((r) => ({
        name: r.name === 'per_km' ? 'Per KM' : r.name === 'custom' ? 'Custom' : 'Fixed',
        count: Number(r.count) || 0,
        value: Number(r.value) || 0,
      }));
    } catch (_) {
      // Preserve analytics availability if vehicle tables are missing
    }

    res.json({
      revenueByMonth,
      collectionsByMonth,
      byType,
      topCustomers,
      seasonStats,
      tripOverview,
      vehicleStats,
      driverStats,
      tripRevenueByMonth,
      tripRevenueByYear,
      tripsByPricingType,
    });
  } catch (err) {
    handleControllerError(req, res, err, 'Generate dashboard analytics');
  }
};
