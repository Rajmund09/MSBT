"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { CalendarDays, Plus, Archive, Trash2, CarFront, ArrowUpRight, Calendar } from "lucide-react";
import { api } from "@/utils/api";
import { useToast } from "@/components/ui/Toast";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  PageHeader, AddButton, EmptyState, Skeleton,
  FormField, Input, SubmitButton
} from "@/components/ui/index";
import { usePermission } from "@/hooks/usePermission";

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN")}`;
const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const STATUS_CONFIG = {
  Active: { color: "text-green-400", bg: "bg-green-500/10", border: "border-green-500/20" },
  Closed: { color: "text-yellow-400", bg: "bg-yellow-500/10", border: "border-yellow-500/20" },
  Archived: { color: "text-white/30", bg: "bg-white/5", border: "border-white/10" },
};

function TableSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-48 w-full" />)}
    </div>
  );
}

function SeasonForm({ onSubmit, loading }) {
  const [form, setForm] = useState({ name: "", startDate: "" });
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = "Season name is required";
    if (!form.startDate) e.startDate = "Start date is required";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) onSubmit(form);
  };

  const set = (f) => (e) => setForm(p => ({ ...p, [f]: e.target.value }));

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <FormField label="Season Name" error={errors.name} required>
        <Input placeholder="e.g. Harvest Season 2026 (Rice)" value={form.name} onChange={set("name")} />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField label="Start Date" error={errors.startDate} required>
          <Input type="date" value={form.startDate} onChange={set("startDate")} />
        </FormField>
        <FormField label="End Date">
          <Input type="date" value={form.endDate} onChange={set("endDate")} />
        </FormField>
      </div>
      <SubmitButton loading={loading}>Create Season</SubmitButton>
    </form>
  );
}

function SeasonCard({ season, onStatusChange, onDelete, index }) {
  const config = STATUS_CONFIG[season.status] || STATUS_CONFIG.Closed;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      layout
      className="group relative flex flex-col gap-5 p-6 rounded-2xl bg-[var(--nav-bg)] backdrop-blur-md border border-[var(--fg)]/15 shadow-[0_8px_30px_rgb(0,0,0,0.06),inset_0_1px_1px_rgba(255,255,255,0.9)] hover:bg-[var(--bg)] transition-all overflow-hidden"
    >
      {/* Status Badge */}
      <div className="flex items-center justify-between">
        <span className={`inline-flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-full font-mono uppercase tracking-widest border ${config.color} ${config.bg} ${config.border}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current" />
          {season.status}
        </span>
        <span className="font-mono text-xs text-[var(--fg-muted)]">#{String(index + 1).padStart(2, "0")}</span>
      </div>

      {/* Name */}
      <div>
        <h3 className="font-display text-xl leading-tight group-hover:italic transition-all">{season.name}</h3>
        <p className="font-mono text-xs text-[var(--fg-muted)] mt-1">
          {fmtDate(season.start_date)} → {fmtDate(season.end_date)}
        </p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-3 gap-3 border-t border-[var(--border)] pt-5">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Revenue</p>
          <p className="font-mono text-sm mt-1">{fmt(season.revenue)}</p>
        </div>
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Collected</p>
          <p className="font-mono text-sm mt-1 text-green-400">{fmt(season.payments)}</p>
        </div>
        <div>
          <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Due</p>
          <p className={`font-mono text-sm mt-1 ${season.outstanding > 0 ? "text-red-400" : ""}`}>{fmt(season.outstanding)}</p>
        </div>
      </div>

      {/* Optional linked Vehicle Trips */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-dashed border-[var(--border)] font-mono text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[var(--fg-muted)]">
          <CarFront size={12} className="text-amber-500" />
          <span>{season.vehicleTrips?.count || 0} Vehicle Trips · {fmt(season.vehicleTrips?.revenue || 0)}</span>
        </span>
        <Link
          href={`/vehicles?seasonId=${season.id}&tab=history`}
          className="inline-flex items-center gap-1 text-[10px] uppercase tracking-widest text-[var(--fg)] hover:underline shrink-0"
        >
          Trips <ArrowUpRight size={11} />
        </Link>
      </div>

      {/* Actions */}
      <div className="flex gap-2 mt-1">
        {season.status !== "Archived" && (
          <>
            {season.status === "Active" && (
              <button
                onClick={() => onStatusChange(season, "Closed")}
                className="flex-1 h-10 rounded-xl text-[11px] font-mono uppercase tracking-widest border border-yellow-500/20 text-yellow-400/70 hover:text-yellow-400 active:text-yellow-400 hover:bg-yellow-500/10 transition-all"
              >
                Close Season
              </button>
            )}
            {season.status === "Closed" && (
              <>
                <button
                  onClick={() => onStatusChange(season, "Active")}
                  className="flex-1 h-10 rounded-xl text-[11px] font-mono uppercase tracking-widest border border-green-500/20 text-green-400/70 hover:text-green-400 active:text-green-400 hover:bg-green-500/10 transition-all"
                >
                  Re-Activate
                </button>
                <button
                  onClick={() => onStatusChange(season, "Archived")}
                  className="h-10 px-4 rounded-xl text-[11px] font-mono uppercase tracking-widest border border-white/10 text-white/30 hover:text-white/60 active:text-white/60 hover:bg-white/5 transition-all flex items-center"
                >
                  <Archive size={13} />
                </button>
              </>
            )}
          </>
        )}
        <button
          onClick={() => onDelete(season)}
          className="h-10 px-4 rounded-xl text-[11px] font-mono uppercase tracking-widest border border-red-500/20 text-red-400/70 hover:text-red-400 active:text-red-400 hover:bg-red-500/10 transition-all flex items-center"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </motion.div>
  );
}

export default function Seasons() {
  const toast = useToast();
  const [seasons, setSeasons] = useState([]);
  const [periods, setPeriods] = useState({ monthly: [], yearly: [] });
  const [viewMode, setViewMode] = useState("seasons"); // seasons | monthly | yearly
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null); // { season, newStatus }
  const [deleteTarget, setDeleteTarget] = useState(null);
  const checkPerm = usePermission();

  const fetchSeasons = useCallback(async () => {
    try {
      const [data, periodData] = await Promise.all([
        api.getSeasons(),
        api.getSeasonPeriods().catch(() => ({ monthly: [], yearly: [] })),
      ]);
      setSeasons(data);
      setPeriods(periodData || { monthly: [], yearly: [] });
    } catch (err) {
      toast(err.message || "Failed to load seasons", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchSeasons(); }, [fetchSeasons]);

  const handleCreate = async (form) => {
    setSubmitting(true);
    try {
      await api.createSeason({ name: form.name, startDate: form.startDate, endDate: form.endDate });
      toast("Season created", "success");
      setCreateOpen(false);
      setLoading(true);
      await fetchSeasons();
    } catch (err) {
      toast(err.message || "Failed to create season", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async () => {
    if (!statusTarget) return;
    try {
      await api.updateSeasonStatus(statusTarget.season.id, { status: statusTarget.newStatus });
      toast(`Season ${statusTarget.newStatus.toLowerCase()}`, "success");
      setStatusTarget(null);
      await fetchSeasons();
    } catch (err) {
      toast(err.message || "Failed to update season", "error");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteSeason(deleteTarget.id);
      toast("Season and all associated data deleted successfully", "success");
      setDeleteTarget(null);
      await fetchSeasons();
    } catch (err) {
      toast(err.message || "Failed to delete season", "error");
    }
  };

  const confirmMsg = statusTarget?.newStatus === "Archived"
    ? `"${statusTarget?.season?.name}" will be permanently archived and cannot accept new entries or payments.`
    : `"${statusTarget?.season?.name}" status will be changed to ${statusTarget?.newStatus}.`;

  return (
    <motion.main
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="container mx-auto px-4 sm:px-6 md:px-12"
    >
      <PageHeader
        title="Seasons & Periods"
        description={`${seasons.length} optional seasons · Monthly & yearly ledgers`}
        action={
          <AddButton onClick={() => { if (checkPerm('seasons', 'create')) setCreateOpen(true); }}>
            <Plus size={14} />
            New Season
          </AddButton>
        }
      />

      {/* Mode Switcher: Optional Seasons | Monthly | Yearly */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="inline-flex p-1 rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.03] gap-1">
          {[
            { id: "seasons", label: `Seasons (${seasons.length})` },
            { id: "monthly", label: `Monthly (${periods.monthly?.length || 0})` },
            { id: "yearly", label: `Yearly (${periods.yearly?.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-3.5 py-2 rounded-xl font-mono text-[10px] sm:text-xs uppercase tracking-widest transition-all ${
                viewMode === tab.id
                  ? "bg-[var(--fg)] text-[var(--bg)] font-medium"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
              style={{ minHeight: "38px" }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Link
          href="/vehicles?seasonId=__none__&tab=history"
          className="inline-flex items-center gap-1.5 font-mono text-[10px] sm:text-xs uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
        >
          <CarFront size={13} className="text-amber-500" />
          Standalone Vehicle Trips <ArrowUpRight size={12} />
        </Link>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : viewMode === "seasons" ? (
        seasons.length === 0 ? (
          <EmptyState
            icon={<CalendarDays size={48} />}
            title="No seasons yet"
            description="Seasons are optional for vehicles, or create one for harvest tracking"
            action={<AddButton onClick={() => { if (checkPerm('seasons', 'create')) setCreateOpen(true); }}><Plus size={14} /> New Season</AddButton>}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {seasons.map((s, i) => (
              <SeasonCard
                key={s.id}
                season={s}
                index={i}
                onStatusChange={(season, newStatus) => {
                  const actionMap = { Active: "edit", Closed: "edit", Archived: "archive" };
                  if (checkPerm('seasons', actionMap[newStatus])) {
                    setStatusTarget({ season, newStatus });
                  }
                }}
                onDelete={(season) => {
                  if (checkPerm('seasons', 'delete')) {
                    setDeleteTarget(season);
                  }
                }}
              />
            ))}
          </div>
        )
      ) : (
        (() => {
          const rows = viewMode === "monthly" ? (periods.monthly || []) : (periods.yearly || []);
          const formatPeriodTitle = (p) => {
            if (viewMode === "yearly") return `Year ${p}`;
            const [y, m] = String(p).split("-");
            const dt = new Date(Number(y), Number(m) - 1, 1);
            return Number.isNaN(dt.getTime()) ? p : dt.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
          };
          return rows.length === 0 ? (
            <EmptyState
              icon={<Calendar size={48} />}
              title={`No ${viewMode} records`}
              description="Entries or vehicle trips logged with dates will appear automatically here."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rows.map((row) => (
                <div
                  key={row.period}
                  className="p-5 sm:p-6 rounded-2xl bg-[var(--nav-bg)] backdrop-blur-md border border-[var(--fg)]/15 flex flex-col gap-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl text-[var(--fg)]">{formatPeriodTitle(row.period)}</h3>
                    <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                      {viewMode === "monthly" ? "Month" : "Year"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-t border-[var(--border)] pt-4">
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Total Rev</p>
                      <p className="font-mono text-sm mt-1">{fmt(row.totalRevenue)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Collected</p>
                      <p className="font-mono text-sm mt-1 text-emerald-500">{fmt(row.totalCollected)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--fg-muted)]">Due</p>
                      <p className={`font-mono text-sm mt-1 ${row.totalOutstanding > 0 ? "text-red-400" : ""}`}>{fmt(row.totalOutstanding)}</p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-3 font-mono text-[11px] flex flex-col gap-1.5">
                    <div className="flex justify-between text-[var(--fg-muted)]">
                      <span>Entries ({row.entryCount})</span>
                      <span className="text-[var(--fg)]">{fmt(row.entryRevenue)}</span>
                    </div>
                    <div className="flex justify-between items-center text-[var(--fg-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <CarFront size={11} className="text-amber-500" />
                        Vehicle Trips ({row.tripCount})
                      </span>
                      <span className="text-[var(--fg)]">{fmt(row.vehicleRevenue)}</span>
                    </div>
                  </div>

                  <Link
                    href={viewMode === "monthly" ? `/vehicles?month=${row.period}&tab=history` : "/vehicles?tab=history"}
                    className="inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-[var(--border)] hover:bg-[var(--fg)]/5 font-mono text-[10px] uppercase tracking-widest text-[var(--fg)] transition-colors"
                  >
                    Open Vehicle Trips <ArrowUpRight size={12} />
                  </Link>
                </div>
              ))}
            </div>
          );
        })()
      )}

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="New Season">
        <SeasonForm onSubmit={handleCreate} loading={submitting} />
      </Modal>

      <ConfirmDialog
        isOpen={!!statusTarget}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleStatusChange}
        title={`${statusTarget?.newStatus} Season?`}
        message={confirmMsg}
        confirmLabel={statusTarget?.newStatus || "Confirm"}
      />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Season?"
        message={`WARNING: This will permanently delete "${deleteTarget?.name}" and ALL associated data (entries, payments, etc.) from the site. This action cannot be undone.`}
        confirmLabel="Delete Everything"
        isDestructive={true}
      />
    </motion.main>
  );
}
