"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Search, Eye, Edit2, Receipt, Trash2, Wallet, ArrowRight,
  Calendar, Filter, SlidersHorizontal, X, CheckCircle2, Clock
} from "lucide-react";
import Modal from "@/components/ui/Modal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { FormField, Input, EmptyState, Skeleton } from "@/components/ui/index";
import { gsap, prefersReducedMotion } from "@/utils/vehicleMotion";

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const fmtDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const STATUS_BADGE = {
  Paid: "bg-emerald-500/10 text-emerald-500 border-emerald-500/25",
  Partial: "bg-amber-500/10 text-amber-500 border-amber-500/25",
  Unpaid: "bg-red-500/10 text-red-400 border-red-500/25",
};

export default function TripHistory({
  trips = [],
  vehicles = [],
  seasons = [],
  initialFilters = null,
  loading = false,
  onEditTrip,
  onOpenBill,
  onRecordPayment,
  onDeleteTrip,
  onFetchTripDetail,
  canEdit = true,
  canDelete = false,
}) {
  const listRef = useRef(null);

  const [search, setSearch] = useState(() => initialFilters?.search || "");
  const [vehicleFilter, setVehicleFilter] = useState(() => initialFilters?.vehicleId || "");
  const [dateFilter, setDateFilter] = useState(() => initialFilters?.date || "");
  const [monthFilter, setMonthFilter] = useState(() => initialFilters?.month || "");
  const [seasonFilter, setSeasonFilter] = useState(() => initialFilters?.seasonId || "");
  const [customerIdFilter, setCustomerIdFilter] = useState(() => initialFilters?.customerId || "");
  const [statusFilter, setStatusFilter] = useState(() => initialFilters?.paymentStatus || "");
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Detail + quick payment modal state
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [payNotes, setPayNotes] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [paySuccessFlash, setPaySuccessFlash] = useState(false);

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      if (q) {
        const match =
          String(t.customer_name || "").toLowerCase().includes(q) ||
          String(t.bill_number || "").toLowerCase().includes(q) ||
          String(t.driver_name || "").toLowerCase().includes(q) ||
          String(t.from_location || "").toLowerCase().includes(q) ||
          String(t.to_location || "").toLowerCase().includes(q);
        if (!match) return false;
      }
      if (vehicleFilter && String(t.vehicle_id) !== String(vehicleFilter)) return false;
      if (dateFilter && String(t.trip_date).slice(0, 10) !== dateFilter) return false;
      if (monthFilter && String(t.trip_date).slice(0, 7) !== monthFilter) return false;
      if (seasonFilter === "__none__" && t.season_id) return false;
      if (seasonFilter && seasonFilter !== "__none__" && String(t.season_id || "") !== String(seasonFilter)) return false;
      if (customerIdFilter && String(t.customer_id || "") !== String(customerIdFilter)) return false;
      if (statusFilter && t.payment_status !== statusFilter) return false;
      return true;
    });
  }, [trips, search, vehicleFilter, dateFilter, monthFilter, seasonFilter, customerIdFilter, statusFilter]);

  useEffect(() => {
    if (!listRef.current || prefersReducedMotion() || loading) return;
    const rows = Array.from(listRef.current.querySelectorAll("[data-trip-row]")).slice(0, 10);
    if (rows.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        rows,
        { opacity: 0, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.24,
          stagger: 0.02,
          ease: "power2.out",
          force3D: true,
          clearProps: "transform",
        }
      );
    }, listRef);

    return () => ctx.revert();
  }, [filteredTrips.length, vehicleFilter, dateFilter, monthFilter, seasonFilter, statusFilter, loading]);

  const openDetails = async (trip) => {
    setDetailData({ trip, payments: [] });
    setDetailLoading(true);
    setPayAmount(trip.remaining_balance > 0 ? String(trip.remaining_balance) : "");
    setPayMethod(trip.payment_method || "Cash");
    setPayNotes("");
    try {
      const res = await onFetchTripDetail(trip.id);
      if (res) {
        setDetailData(res);
        setPayAmount(res.trip.remaining_balance > 0 ? String(res.trip.remaining_balance) : "");
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    if (!detailData?.trip || payBusy) return;
    const amt = parseFloat(payAmount);
    if (!amt || amt <= 0) return;
    setPayBusy(true);
    try {
      const updated = await onRecordPayment(detailData.trip.id, {
        amount: amt,
        paymentMethod: payMethod,
        notes: payNotes,
      });
      if (updated) {
        setDetailData(updated);
        setPayAmount(updated.trip.remaining_balance > 0 ? String(updated.trip.remaining_balance) : "");
        setPayNotes("");
        setPaySuccessFlash(true);
        setTimeout(() => setPaySuccessFlash(false), 2600);
      }
    } finally {
      setPayBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await onDeleteTrip(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeFilterCount = [vehicleFilter, dateFilter, monthFilter, seasonFilter, customerIdFilter, statusFilter].filter(Boolean).length;
  const hasFilters = Boolean(search || activeFilterCount > 0);

  const clearAllFilters = () => {
    setSearch("");
    setVehicleFilter("");
    setDateFilter("");
    setMonthFilter("");
    setSeasonFilter("");
    setCustomerIdFilter("");
    setStatusFilter("");
  };

  return (
    <section className="rounded-2xl sm:rounded-3xl border border-[var(--border)] bg-white dark:bg-[#111] shadow-sm p-3.5 sm:p-8 flex flex-col gap-4 sm:gap-6">
      {/* Header & Count */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border)] pb-4 sm:pb-5">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
            Ledger Archive
          </span>
          <h2 className="font-display text-xl sm:text-3xl text-[var(--fg)] tracking-tight">
            Trip History & Management
          </h2>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-[var(--fg-muted)]">
          <span className="px-2.5 sm:px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--fg)]/[0.03] text-[11px]">
            {filteredTrips.length} / {trips.length} trips
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-full border border-[var(--border)] hover:bg-[var(--fg)]/5 text-[var(--fg)] transition-colors text-[11px]"
              style={{ minHeight: "32px" }}
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Search & Filters (mobile collapsible filter drawer, always open on md+) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--fg-muted)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search customer, driver, route or bill #…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] placeholder-[var(--fg)]/35 focus:outline-none focus:border-[var(--fg)]/30"
              style={{ minHeight: "42px" }}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMobileFilters((v) => !v)}
            aria-label="Toggle trip filters"
            className={`md:hidden relative inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border font-mono text-[10px] uppercase tracking-widest transition-colors shrink-0 ${
              showMobileFilters || activeFilterCount > 0
                ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]"
                : "border-[var(--border)] bg-[var(--fg)]/[0.04] text-[var(--fg)]"
            }`}
            style={{ minHeight: "42px", minWidth: "42px" }}
          >
            <SlidersHorizontal size={14} />
            {activeFilterCount > 0 && (
              <span className="font-mono text-[10px] font-bold">{activeFilterCount}</span>
            )}
          </button>
        </div>

        <div className={`${showMobileFilters ? "grid" : "hidden"} md:grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3`}>
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="w-full px-3 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--fg)]/30"
            style={{ minHeight: "42px" }}
          >
            <option value="">All Vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>

          <select
            value={seasonFilter}
            onChange={(e) => setSeasonFilter(e.target.value)}
            className="w-full px-3 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--fg)]/30"
            style={{ minHeight: "42px" }}
          >
            <option value="">All Seasons / Standalone</option>
            <option value="__none__">Standalone (No Season)</option>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="month"
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(e.target.value);
              if (e.target.value) setDateFilter("");
            }}
            className="w-full px-3 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--fg)]/30"
            style={{ minHeight: "42px" }}
          />

          <input
            type="date"
            aria-label="Filter by exact date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              if (e.target.value) setMonthFilter("");
            }}
            className="w-full px-3 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--fg)]/30"
            style={{ minHeight: "42px" }}
          />

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="col-span-2 lg:col-span-1 w-full px-3 rounded-xl bg-[var(--fg)]/[0.04] border border-[var(--border)] text-xs sm:text-sm font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--fg)]/30"
            style={{ minHeight: "42px" }}
          >
            <option value="">All Payment Status</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
          </select>
        </div>
      </div>

      {/* Content */}
      <div ref={listRef}>
        {loading ? (
          <div className="flex flex-col gap-3">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : filteredTrips.length === 0 ? (
          <EmptyState
            icon={<Filter size={32} />}
            title={hasFilters ? "No matching trips" : "No trips logged yet"}
            description={
              hasFilters
                ? "Try clearing one or more search filters."
                : "Create your first trip above to generate a bill and track payments."
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-[var(--border)]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--fg)]/[0.02] font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                    <th className="py-3.5 px-4">Bill #</th>
                    <th className="py-3.5 px-4">Customer</th>
                    <th className="py-3.5 px-4">Vehicle / Driver</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Journey</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)] font-mono text-xs">
                  {filteredTrips.map((trip) => (
                    <tr
                      key={trip.id}
                      data-trip-row
                      className="hover:bg-[var(--fg)]/[0.02] transition-colors group"
                    >
                      <td className="py-3.5 px-4 font-medium text-[var(--fg)] whitespace-nowrap">
                        {trip.bill_number}
                      </td>
                      <td className="py-3.5 px-4">
                        {trip.customer_id ? (
                          <Link href={`/customers/${trip.customer_id}`} className="font-medium text-[var(--fg)] hover:underline">
                            {trip.customer_name}
                          </Link>
                        ) : (
                          <div className="font-medium text-[var(--fg)]">{trip.customer_name}</div>
                        )}
                        {(trip.passenger_count || trip.season_name) ? (
                          <div className="text-[10px] text-[var(--fg-muted)]">
                            {trip.passenger_count ? `${trip.passenger_count} pax` : ""}
                            {trip.passenger_count && trip.season_name ? " · " : ""}
                            {trip.season_name || ""}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-[var(--fg)]">{trip.vehicle_name}</div>
                        <div className="text-[10px] text-[var(--fg-muted)]">Driver: {trip.driver_name}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[var(--fg-muted)]">
                        <div>{fmtDate(trip.trip_date)}</div>
                        {trip.trip_time && <div className="text-[10px]">{trip.trip_time}</div>}
                      </td>
                      <td className="py-3.5 px-4 max-w-[220px]">
                        <div className="flex items-center gap-1.5 text-[var(--fg)] truncate">
                          <span className="truncate">{trip.from_location}</span>
                          <ArrowRight size={11} className="shrink-0 text-[var(--fg-muted)]" />
                          <span className="truncate">{trip.to_location}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-medium text-[var(--fg)]">{fmt(trip.final_amount)}</div>
                        {Number(trip.remaining_balance) > 0 && (
                          <div className="text-[10px] text-amber-500">Bal: {fmt(trip.remaining_balance)}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[10px] uppercase tracking-widest ${STATUS_BADGE[trip.payment_status] || STATUS_BADGE.Unpaid}`}>
                          {trip.payment_status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetails(trip)}
                            title="View Details & Payment"
                            className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--fg)]/5 flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
                            style={{ minHeight: "32px", minWidth: "32px" }}
                          >
                            <Eye size={13} />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEditTrip(trip)}
                              title="Edit Trip"
                              className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--fg)]/5 flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
                              style={{ minHeight: "32px", minWidth: "32px" }}
                            >
                              <Edit2 size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenBill(trip)}
                            title="Generate / Download Bill"
                            className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--fg)] text-[var(--fg)] hover:text-[var(--bg)] flex items-center justify-center transition-colors"
                            style={{ minHeight: "32px", minWidth: "32px" }}
                          >
                            <Receipt size={13} />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(trip)}
                              title="Delete Trip"
                              className="w-8 h-8 rounded-lg border border-red-500/20 hover:bg-red-500/15 flex items-center justify-center text-red-400 transition-colors"
                              style={{ minHeight: "32px", minWidth: "32px" }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Compact Cards */}
            <div className="md:hidden flex flex-col gap-2.5">
              {filteredTrips.map((trip) => (
                <div
                  key={trip.id}
                  data-trip-row
                  className="rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-3.5 flex flex-col gap-2.5 font-mono"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)] truncate">
                        {trip.bill_number} · {fmtDate(trip.trip_date)}
                      </div>
                      {trip.customer_id ? (
                        <Link
                          href={`/customers/${trip.customer_id}`}
                          className="font-display text-base text-[var(--fg)] mt-0.5 hover:underline block truncate"
                        >
                          {trip.customer_name}
                        </Link>
                      ) : (
                        <h4 className="font-display text-base text-[var(--fg)] mt-0.5 truncate">{trip.customer_name}</h4>
                      )}
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[9px] uppercase tracking-widest ${STATUS_BADGE[trip.payment_status] || STATUS_BADGE.Unpaid}`}>
                      {trip.payment_status}
                    </span>
                  </div>

                  <div className="text-[11px] text-[var(--fg)] flex items-center gap-1.5 flex-wrap">
                    <span className="truncate max-w-[44%]">{trip.from_location}</span>
                    <ArrowRight size={11} className="shrink-0 text-[var(--fg-muted)]" />
                    <span className="truncate max-w-[44%]">{trip.to_location}</span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)] border-t border-[var(--border)] pt-2">
                    <span className="truncate pr-2">
                      {trip.vehicle_name} · {trip.driver_name}
                      {trip.season_name ? ` · ${trip.season_name}` : ""}
                    </span>
                    <div className="text-right shrink-0">
                      <span className="text-sm font-medium text-[var(--fg)]">{fmt(trip.final_amount)}</span>
                      {Number(trip.remaining_balance) > 0 && (
                        <span className="block text-[9px] text-amber-500">Due: {fmt(trip.remaining_balance)}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openDetails(trip)}
                      aria-label="View trip details"
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[11px] py-2"
                      style={{ minHeight: "38px" }}
                    >
                      <Eye size={13} /> View
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEditTrip(trip)}
                        aria-label="Edit trip"
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[11px] py-2"
                        style={{ minHeight: "38px" }}
                      >
                        <Edit2 size={13} /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenBill(trip)}
                      aria-label="Open bill"
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-[11px] py-2"
                      style={{ minHeight: "38px" }}
                    >
                      <Receipt size={13} /> Bill
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(trip)}
                        aria-label="Delete trip"
                        className="w-10 rounded-xl border border-red-500/20 text-red-400 flex items-center justify-center"
                        style={{ minHeight: "38px" }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Trip Details & Payment Collection Modal */}
      <Modal
        isOpen={!!detailData}
        onClose={() => setDetailData(null)}
        title={detailData?.trip ? `Trip ${detailData.trip.bill_number}` : "Trip Details"}
        maxWidth="max-w-2xl"
      >
        {detailData?.trip && (
          <div className="flex flex-col gap-5 font-mono text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4 rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02]">
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Customer</div>
                <div className="text-sm font-medium text-[var(--fg)] mt-1">{detailData.trip.customer_name}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Vehicle</div>
                <div className="text-sm text-[var(--fg)] mt-1">{detailData.trip.vehicle_name}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Driver</div>
                <div className="text-sm text-[var(--fg)] mt-1">{detailData.trip.driver_name}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Date & Time</div>
                <div className="text-sm text-[var(--fg)] mt-1">
                  {fmtDate(detailData.trip.trip_date)}
                  {detailData.trip.trip_time ? ` · ${detailData.trip.trip_time}` : ""}
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Journey</div>
                <div className="text-sm text-[var(--fg)] mt-1">
                  {detailData.trip.from_location} → {detailData.trip.to_location}
                </div>
              </div>
              {detailData.trip.passenger_count ? (
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Passengers</div>
                  <div className="text-sm text-[var(--fg)] mt-1">{detailData.trip.passenger_count}</div>
                </div>
              ) : null}
              {detailData.trip.notes ? (
                <div className="col-span-2 sm:col-span-3">
                  <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Notes</div>
                  <div className="text-xs text-[var(--fg)] mt-1">{detailData.trip.notes}</div>
                </div>
              ) : null}
            </div>

            {/* Pricing & Payment Summary */}
            <div className="rounded-2xl border border-[var(--border)] p-4 flex flex-col gap-2">
              <div className="flex justify-between">
                <span className="text-[var(--fg-muted)]">Pricing Type</span>
                <span className="uppercase">{detailData.trip.pricing_type.replace("_", " ")}</span>
              </div>
              {detailData.trip.pricing_type === "per_km" && detailData.trip.distance_km && (
                <div className="flex justify-between">
                  <span className="text-[var(--fg-muted)]">Distance Breakdown</span>
                  <span>
                    {detailData.trip.distance_km} km × {fmt(detailData.trip.rate_per_km)}/km
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-medium pt-1 border-t border-[var(--border)]">
                <span>Total Amount</span>
                <span>{fmt(detailData.trip.final_amount)}</span>
              </div>
              <div className="flex justify-between text-emerald-500">
                <span>Amount Paid</span>
                <span>{fmt(detailData.trip.amount_paid)}</span>
              </div>
              <div className="flex justify-between font-medium text-sm">
                <span>Remaining Balance</span>
                <span className={Number(detailData.trip.remaining_balance) > 0 ? "text-amber-500" : "text-emerald-500"}>
                  {fmt(detailData.trip.remaining_balance)}
                </span>
              </div>
            </div>

            {/* Payment Recorded Success Feedback */}
            {paySuccessFlash && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-xs animate-[pulse_0.6s_ease-out_1]">
                <CheckCircle2 size={16} className="shrink-0" />
                <span>Payment recorded & balance updated ({detailData.trip.payment_status})</span>
              </div>
            )}

            {/* Record Remaining Payment Form */}
            {canEdit && Number(detailData.trip.remaining_balance) > 0 && (
              <form onSubmit={handlePaySubmit} className="rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                  <Wallet size={12} /> Record Payment
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    type="number"
                    min="0.01"
                    max={detailData.trip.remaining_balance}
                    step="0.01"
                    placeholder="Amount"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono"
                    style={{ minHeight: "44px" }}
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                  <button
                    type="submit"
                    disabled={payBusy}
                    className="rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs uppercase tracking-widest font-medium hover:opacity-90 disabled:opacity-50"
                    style={{ minHeight: "44px" }}
                  >
                    {payBusy ? "Saving…" : "Record Payment"}
                  </button>
                </div>
              </form>
            )}

            {/* Payment History List */}
            {!detailLoading && detailData.payments?.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">Payment History</div>
                {detailData.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[var(--border)]">
                    <div>
                      <span className="text-[var(--fg)]">{p.payment_method || "Cash"}</span>
                      <span className="text-[var(--fg-muted)] ml-2">{fmtDate(p.payment_date)}</span>
                    </div>
                    <span className="text-emerald-500 font-medium">{fmt(p.amount)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => {
                  const t = detailData.trip;
                  setDetailData(null);
                  onOpenBill(t);
                }}
                className="inline-flex items-center gap-2 px-5 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs uppercase tracking-widest font-medium"
                style={{ minHeight: "42px" }}
              >
                <Receipt size={14} /> Open / Download Bill
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Trip Record?"
        message={
          deleteTarget
            ? `Permanently delete trip ${deleteTarget.bill_number} for ${deleteTarget.customer_name}?`
            : ""
        }
        loading={deleteBusy}
      />
    </section>
  );
}
