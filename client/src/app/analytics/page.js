"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";
import { api } from "@/utils/api";
import { useToast } from "@/components/ui/Toast";
import { PageHeader, Skeleton, Select } from "@/components/ui/index";
import Link from "next/link";
import { BarChart2, CarFront, ArrowUpRight, Users } from "lucide-react";

const COLORS = ["#818cf8", "#a78bfa", "#fb923c", "#34d399", "#f43f5e", "#06b6d4", "#eab308"];
const THEME_COLORS = { Trip: "#818cf8", Hour: "#c084fc", Minute: "#a78bfa", Trade: "#fb923c" };

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN")}`;
const fmtShort = (n) => {
  n = Number(n || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
  return `₹${n}`;
};

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-[var(--bg)] border border-[var(--border)] text-[var(--fg)] rounded-xl px-4 py-3 text-xs font-mono shadow-xl">
      <p className="text-[var(--fg-muted)] mb-2">{label}</p>
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-current" />
          {p.name}: {fmtShort(p.value)}
        </p>
      ))}
    </div>
  );
};

function ChartCard({ title, children, loading }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="p-6 rounded-3xl bg-[var(--nav-bg)] backdrop-blur-md border border-[var(--fg)]/15 shadow-[0_8px_30px_rgb(0,0,0,0.06),inset_0_1px_1px_rgba(255,255,255,0.9)] flex flex-col gap-5"
    >
      <h3 className="font-mono text-[11px] uppercase tracking-widest text-[var(--fg-muted)]">{title}</h3>
      {loading ? <Skeleton className="h-60" /> : children}
    </motion.div>
  );
}

export default function Analytics() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [seasons, setSeasons] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState("");
  const [periodMode, setPeriodMode] = useState("all"); // all | month | year
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [periodYear, setPeriodYear] = useState(() => String(new Date().getFullYear()));

  useEffect(() => {
    api.getSeasons().then(setSeasons).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = {};
    if (selectedSeason) params.seasonId = selectedSeason;
    if (periodMode === "month" && periodMonth) params.month = periodMonth;
    if (periodMode === "year" && periodYear) params.year = periodYear;
    api.getAnalytics(params)
      .then(d => {
        // Coerce numerical values returned as strings by PostgreSQL pg client
        if (d) {
          if (d.byType) {
            d.byType = d.byType.map(x => ({ ...x, value: Number(x.value) || 0 }));
          }
          if (d.revenueByMonth) {
            d.revenueByMonth = d.revenueByMonth.map(x => ({ ...x, value: Number(x.value) || 0 }));
          }
          if (d.collectionsByMonth) {
            d.collectionsByMonth = d.collectionsByMonth.map(x => ({ ...x, value: Number(x.value) || 0 }));
          }
          if (d.topCustomers) {
            d.topCustomers = d.topCustomers.map(x => ({
              ...x,
              revenue: Number(x.revenue) || 0,
              paid: Number(x.paid) || 0
            }));
          }
          if (d.seasonStats) {
            d.seasonStats = d.seasonStats.map(x => ({
              ...x,
              revenue: Number(x.revenue) || 0,
              paid: Number(x.paid) || 0,
              vehicle_revenue: Number(x.vehicle_revenue) || 0,
            }));
          }
        }
        setData(d);
        setLoading(false);
      })
      .catch(err => {
        toast(err.message, "error");
        setLoading(false);
      });
  }, [selectedSeason, periodMode, periodMonth, periodYear, toast]);

  const monthFmt = (m) => {
    if (!m) return "";
    const [y, mo] = m.split("-");
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return `${months[parseInt(mo) - 1]} '${y.slice(2)}`;
  };

  // Merge revenue + collections by month
  const trendData = (() => {
    if (!data) return [];
    const map = {};
    (data.revenueByMonth || []).forEach(r => {
      map[r.month] = { month: monthFmt(r.month), revenue: r.value };
    });
    (data.collectionsByMonth || []).forEach(r => {
      if (map[r.month]) map[r.month].collections = r.value;
      else map[r.month] = { month: monthFmt(r.month), collections: r.value };
    });
    return Object.values(map);
  })();

  return (
    <motion.main
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="container mx-auto px-4 sm:px-6 md:px-12"
    >
      <PageHeader
        title="Analytics"
        description="Business intelligence & vehicle performance metrics"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={selectedSeason}
              onChange={e => setSelectedSeason(e.target.value)}
              className="w-40 sm:w-44 h-10"
            >
              <option value="">All Seasons (Optional)</option>
              {seasons.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Select
              value={periodMode}
              onChange={e => setPeriodMode(e.target.value)}
              className="w-32 h-10"
            >
              <option value="all">All Time</option>
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </Select>
            {periodMode === "month" && (
              <input
                type="month"
                value={periodMonth}
                onChange={e => setPeriodMonth(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white dark:bg-[#111] border border-[var(--border)] text-xs font-mono text-[var(--fg)]"
              />
            )}
            {periodMode === "year" && (
              <Select
                value={periodYear}
                onChange={e => setPeriodYear(e.target.value)}
                className="w-28 h-10"
              >
                {[0, 1, 2, 3].map(off => {
                  const y = String(new Date().getFullYear() - off);
                  return <option key={y} value={y}>{y}</option>;
                })}
              </Select>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {/* Revenue vs Collections Trend */}
        <ChartCard title="Revenue vs Collections (Monthly)" loading={loading}>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={trendData} margin={{ top: 5, right: 5, left: -10, bottom: 5 }}>
              <defs>
                <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--fg)" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="var(--fg)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="month" tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} />
              <YAxis tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} tickFormatter={fmtShort} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="revenue" name="Revenue" stroke="var(--fg)" strokeWidth={1.5} fill="url(#gRev)" />
              <Area type="monotone" dataKey="collections" name="Collected" stroke="#10b981" strokeWidth={1.5} fill="url(#gCol)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* By Entry Type */}
        <ChartCard title="Revenue by Entry Type" loading={loading}>
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            <div className="w-full sm:w-1/2 h-[180px] relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.byType || []}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={70}
                    innerRadius={38}
                    strokeWidth={0}
                  >
                    {(data?.byType || []).map((entry, i) => (
                      <Cell key={i} fill={THEME_COLORS[entry.name] || COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-row sm:flex-col gap-3 sm:gap-3 flex-wrap justify-center sm:justify-start shrink-0 w-full sm:w-1/2">
              {(data?.byType || []).map((t, i) => (
                <div key={t.name} className="flex items-center justify-between gap-3 w-[120px] sm:w-full">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: THEME_COLORS[t.name] || COLORS[i % COLORS.length] }} />
                    <span className="font-mono text-xs text-[var(--fg-muted)] truncate">{t.name}</span>
                  </div>
                  <span className="font-mono text-xs shrink-0">{fmtShort(t.value)}</span>
                </div>
              ))}
            </div>
          </div>
        </ChartCard>

        {/* Top Customers */}
        <ChartCard title="Top 10 Customers by Revenue" loading={loading}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={(data?.topCustomers || []).map(c => ({ name: c.name.split(" ")[0], revenue: c.revenue, paid: c.paid }))} layout="vertical" margin={{ left: 0, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis type="number" tick={{ fill: "var(--fg-muted)", fontSize: 9, fontFamily: "monospace" }} tickFormatter={fmtShort} />
              <YAxis type="category" dataKey="name" tick={{ fill: "var(--fg)", fontSize: 9, fontFamily: "monospace" }} width={52} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="revenue" name="Revenue" fill="var(--fg)" fillOpacity={0.12} radius={[0, 4, 4, 0]} />
              <Bar dataKey="paid" name="Paid" fill="#10b981" fillOpacity={0.4} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* Season Comparison */}
        <ChartCard title="Season Comparison" loading={loading}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={(data?.seasonStats || []).map(s => ({ name: s.name.split(" ").slice(0,2).join(" "), revenue: s.revenue, paid: s.paid }))} margin={{ left: -10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fill: "var(--fg-muted)", fontSize: 8, fontFamily: "monospace" }} />
              <YAxis tick={{ fill: "var(--fg-muted)", fontSize: 9, fontFamily: "monospace" }} tickFormatter={fmtShort} width={42} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="revenue" name="Revenue" fill="var(--fg)" fillOpacity={0.12} radius={[4, 4, 0, 0]} />
              <Bar dataKey="paid" name="Paid" fill="#10b981" fillOpacity={0.4} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Vehicle & Fleet Analytics Section */}
      <section className="mt-8 sm:mt-10 flex flex-col gap-5 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-[var(--fg-muted)]">
            <CarFront size={14} className="text-amber-500" />
            <span>Fleet & Trip Intelligence</span>
          </div>
          <Link
            href="/vehicles?tab=history"
            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
          >
            Open Vehicles Desk <ArrowUpRight size={12} />
          </Link>
        </div>

        {/* Vehicle KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: "Total Trips", val: String(data?.tripOverview?.totalTrips || 0) },
            { label: "Fleet Revenue", val: fmt(data?.tripOverview?.revenue || 0) },
            { label: "Trip Collected", val: fmt(data?.tripOverview?.paid || 0), green: true },
            { label: "Total Distance", val: `${data?.tripOverview?.distanceKm || 0} km` },
          ].map((tile) => (
            <div
              key={tile.label}
              className="p-4 rounded-2xl bg-[var(--nav-bg)] border border-[var(--fg)]/15 flex flex-col gap-1.5"
            >
              <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">{tile.label}</span>
              <span className={`font-mono text-lg sm:text-2xl font-medium ${tile.green ? "text-emerald-500" : "text-[var(--fg)]"}`}>
                {loading ? "…" : tile.val}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {/* Vehicle Fleet Performance */}
          <ChartCard title="Revenue by Vehicle (Fleet Breakdown)" loading={loading}>
            {(data?.vehicleStats || []).length === 0 ? (
              <p className="font-mono text-xs text-[var(--fg-muted)] py-12 text-center">No vehicle trips recorded in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data.vehicleStats} margin={{ left: -10, right: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} />
                  <YAxis tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} tickFormatter={fmtShort} width={44} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="revenue" name="Billed" fill="#f59e0b" fillOpacity={0.7} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="paid" name="Collected" fill="#10b981" fillOpacity={0.75} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Monthly / Yearly Trip Revenue */}
          <ChartCard title={periodMode === "year" ? "Trip Revenue (Yearly)" : "Trip Revenue (Monthly)"} loading={loading}>
            {(periodMode === "year" ? (data?.tripRevenueByYear || []) : (data?.tripRevenueByMonth || [])).length === 0 ? (
              <p className="font-mono text-xs text-[var(--fg-muted)] py-12 text-center">No monthly/yearly trip series yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={
                    periodMode === "year"
                      ? (data?.tripRevenueByYear || []).map((r) => ({ label: r.year, revenue: r.revenue, paid: r.paid }))
                      : (data?.tripRevenueByMonth || []).map((r) => ({ label: monthFmt(r.month), revenue: r.revenue, paid: r.paid }))
                  }
                  margin={{ left: -10, right: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="label" tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} />
                  <YAxis tick={{ fill: "var(--fg-muted)", fontSize: 10, fontFamily: "monospace" }} tickFormatter={fmtShort} width={44} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="revenue" name="Revenue" fill="var(--fg)" fillOpacity={0.35} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="paid" name="Collected" fill="#10b981" fillOpacity={0.75} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        {/* Driver Attribution Strip */}
        {(data?.driverStats || []).length > 0 && (
          <div className="p-5 rounded-3xl bg-[var(--nav-bg)] border border-[var(--fg)]/15">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-mono text-[11px] uppercase tracking-widest text-[var(--fg-muted)] flex items-center gap-2">
                <Users size={13} /> Driver Attribution
              </h3>
              <Link href="/users" className="font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)]">
                Staff Directory →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.driverStats.map((d) => (
                <Link
                  key={`${d.userId || "ext"}-${d.name}`}
                  href={`/vehicles?driver=${encodeURIComponent(d.name)}&tab=history`}
                  className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--fg)]/25 transition-colors font-mono text-xs"
                >
                  <div>
                    <div className="font-display text-base text-[var(--fg)]">{d.name}</div>
                    <div className="text-[10px] text-[var(--fg-muted)]">{d.trips} trips</div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-[var(--fg)]">{fmt(d.revenue)}</div>
                    <div className="text-[10px] text-emerald-500">{fmt(d.paid)} paid</div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>
    </motion.main>
  );
}
