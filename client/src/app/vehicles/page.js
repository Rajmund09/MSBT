"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Plus, Receipt, ArrowRight, RefreshCw, CarFront, Activity, Clock, Wallet, History } from "lucide-react";
import { api } from "@/utils/api";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/components/ui/Toast";
import { usePermission } from "@/hooks/usePermission";
import { Skeleton } from "@/components/ui/index";
import TripForm from "@/components/vehicles/TripForm";
import TripHistory from "@/components/vehicles/TripHistory";
import TripInvoiceModal from "@/components/vehicles/TripInvoiceModal";
import FleetManagerModal from "@/components/vehicles/FleetManagerModal";
import VehicleIllustration from "@/components/vehicles/VehicleIllustration";
import SuccessCelebrationModal from "@/components/vehicles/SuccessCelebrationModal";
import {
  playVehicleWorkspaceEntrance,
  playConfirmationBurst,
  runCipherReveal,
} from "@/utils/vehicleMotion";

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function TripConfirmationBanner({ trip, mode = "created", onGenerateBill, onCreateAnother, onDismiss }) {
  const bannerRef = useRef(null);
  const [cipherNo, setCipherNo] = useState(trip?.bill_number || "");

  useEffect(() => {
    if (!trip || !bannerRef.current) return;
    bannerRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const cancelCipher = runCipherReveal(trip.bill_number, setCipherNo, { durationMs: 480 });
    const cleanupBurst = playConfirmationBurst(bannerRef.current);
    return () => {
      cancelCipher();
      cleanupBurst();
    };
  }, [trip]);

  if (!trip) return null;

  return (
    <div ref={bannerRef} className="mb-4 sm:mb-6">
      <div
        data-confirm-card
        className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-[#f6f5f0] dark:bg-[#141413] p-4 sm:p-6"
      >
        {/* Emerald shimmer sweep */}
        <div
          data-confirm-sweep
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-emerald-500/15 to-transparent opacity-0"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {/* Custom animated SVG confirmation emblem with ripple & sparks */}
            <div className="flex items-center gap-4">
              <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                <span
                  data-confirm-ripple
                  className="absolute inset-1 rounded-full border-2 border-emerald-500/45 opacity-0 pointer-events-none"
                />
                <svg viewBox="0 0 56 56" className="w-14 h-14 text-emerald-500" fill="none">
                  <circle
                    data-confirm-ring
                    cx="28"
                    cy="28"
                    r="22"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    data-confirm-check
                    d="M19 28.5L25.5 35L38 22"
                    stroke="currentColor"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle data-confirm-spark cx="28" cy="3" r="1.8" fill="currentColor" />
                  <circle data-confirm-spark cx="51" cy="18" r="1.8" fill="currentColor" />
                  <circle data-confirm-spark cx="48" cy="44" r="1.8" fill="currentColor" />
                  <circle data-confirm-spark cx="8" cy="42" r="1.8" fill="currentColor" />
                  <circle data-confirm-spark cx="6" cy="18" r="1.8" fill="currentColor" />
                  <circle data-confirm-spark cx="28" cy="53" r="1.8" fill="currentColor" />
                </svg>
              </div>

              {/* Mini selected vehicle sticker gliding onto stage */}
              <div data-confirm-vehicle className="hidden sm:block shrink-0">
                <VehicleIllustration
                  visualKey={trip.visual_key}
                  vehicleName={trip.vehicle_name}
                  active={true}
                  className="w-24 h-14"
                />
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                <span>{mode === "updated" ? "Trip Updated & Saved" : "Trip Dispatched & Confirmed"}</span>
                <span>·</span>
                <span className="font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20">
                  {cipherNo}
                </span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl text-[var(--fg)] mt-1">
                {trip.customer_name} — {trip.vehicle_name}
              </h3>
              <p className="font-mono text-xs text-[var(--fg-muted)] mt-1 flex flex-wrap items-center gap-1.5">
                <span>{trip.from_location}</span>
                <ArrowRight size={12} />
                <span>{trip.to_location}</span>
                <span>·</span>
                <span className="text-[var(--fg)] font-medium">{fmt(trip.final_amount)}</span>
                <span>({trip.payment_status})</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-confirm-action
              onClick={() => onGenerateBill(trip)}
              className="inline-flex items-center gap-2 px-5 rounded-xl bg-[var(--fg)] text-[var(--bg)] font-mono text-xs uppercase tracking-widest font-medium hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
              style={{ minHeight: "44px" }}
            >
              <Receipt size={14} />
              {Number(trip.bill_generated) === 1 ? "View / Download Bill" : "Generate Bill"}
            </button>
            <button
              type="button"
              data-confirm-action
              onClick={onCreateAnother}
              className="inline-flex items-center gap-2 px-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-xs uppercase tracking-widest text-[var(--fg)] active:scale-[0.98] transition-all cursor-pointer"
              style={{ minHeight: "44px" }}
            >
              <Plus size={14} />
              Create Another Trip
            </button>
            <button
              type="button"
              data-confirm-action
              onClick={onDismiss}
              className="px-3 py-2 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function VehiclesPage() {
  const { hasPermission } = useAuth();
  const checkPerm = usePermission();
  const toast = useToast();

  const pageRef = useRef(null);
  const formSectionRef = useRef(null);
  const hasEnteredRef = useRef(false);

  const [vehicles, setVehicles] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [staff, setStaff] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [trips, setTrips] = useState([]);
  const [summary, setSummary] = useState({
    totalTrips: 0,
    todayTrips: 0,
    totalRevenue: 0,
    pendingPayments: 0,
  });

  const [mobileSection, setMobileSection] = useState("dispatch");
  const [historyFilters, setHistoryFilters] = useState(null);
  const [formPrefill, setFormPrefill] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingTrip, setEditingTrip] = useState(null);
  const [confirmedTrip, setConfirmedTrip] = useState(null);
  const [confirmMode, setConfirmMode] = useState("created");
  const [resetSignal, setResetSignal] = useState(0);

  // Invoice Modal State
  const [invoiceState, setInvoiceState] = useState({
    open: false,
    trip: null,
    payments: [],
    justGenerated: false,
  });

  // Fleet Manager Modal State
  const [fleetModalOpen, setFleetModalOpen] = useState(false);

  // Paytm / Duolingo Hero Celebration State
  const [celebration, setCelebration] = useState({
    open: false,
    title: "",
    headline: "",
    subtitle: "",
    badgeText: "",
    trip: null,
    primaryActionLabel: "",
    onPrimaryAction: null,
  });

  const canView = hasPermission("vehicles", "view");
  const canCreate = hasPermission("vehicles", "create");
  const canEdit = hasPermission("vehicles", "edit");
  const canDelete = hasPermission("vehicles", "delete");
  const canManageFleet = hasPermission("vehicles", "manage_fleet");

  // Compute URL deep-link filters cleanly inside fetch callback (avoids sync setState-in-effect and SSR mismatch)
  const applyUrlParams = useCallback(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const driver = sp.get("driver") || "";
    const customerId = sp.get("customerId") || "";
    const customerName = sp.get("customerName") || "";
    const seasonId = sp.get("seasonId") || "";
    const date = sp.get("date") || "";
    const month = sp.get("month") || "";
    const vehicleId = sp.get("vehicleId") || "";
    const tab = sp.get("tab") || "";
    const action = sp.get("action") || "";

    if (action === "new" && (customerId || customerName || seasonId || driver || date)) {
      setFormPrefill({
        customerId,
        customerName,
        seasonId: seasonId === "__none__" ? "" : seasonId,
        driverName: driver,
        tripDate: date,
      });
      setMobileSection("dispatch");
    } else if (driver || customerId || seasonId || date || month || vehicleId || tab === "history") {
      setHistoryFilters({
        search: driver || "",
        customerId: customerId || "",
        seasonId: seasonId || "",
        date: date || "",
        month: month || "",
        vehicleId: vehicleId || "",
      });
      setMobileSection("history");
    }
  }, []);

  const fetchAllData = useCallback(async () => {
    const [vehRes, tripRes, sumRes, custRes, staffRes, seasonRes] = await Promise.all([
      api.getVehicles(),
      api.getTrips(),
      api.getTripSummary(),
      api.getCustomers().catch(() => []),
      api.getUsers().catch(() => []),
      api.getSeasons().catch(() => []),
    ]);
    setVehicles(vehRes);
    setTrips(tripRes);
    setSummary(sumRes);
    setCustomers(Array.isArray(custRes) ? custRes : []);
    setStaff(Array.isArray(staffRes) ? staffRes : []);
    setSeasons(Array.isArray(seasonRes) ? seasonRes.filter((s) => s.status !== "Archived") : []);
  }, []);

  const loadAll = useCallback(async ({ silent = true } = {}) => {
    if (!canView) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      await fetchAllData();
    } catch (err) {
      toast(err.message || "Failed to load Vehicle & Trip Management data", "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canView, fetchAllData, toast]);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    Promise.all([
      api.getVehicles(),
      api.getTrips(),
      api.getTripSummary(),
      api.getCustomers().catch(() => []),
      api.getUsers().catch(() => []),
      api.getSeasons().catch(() => []),
    ])
      .then(([vehRes, tripRes, sumRes, custRes, staffRes, seasonRes]) => {
        if (!active) return;
        setVehicles(vehRes);
        setTrips(tripRes);
        setSummary(sumRes);
        setCustomers(Array.isArray(custRes) ? custRes : []);
        setStaff(Array.isArray(staffRes) ? staffRes : []);
        setSeasons(Array.isArray(seasonRes) ? seasonRes.filter((s) => s.status !== "Archived") : []);
        applyUrlParams();
      })
      .catch((err) => {
        if (active) toast(err.message || "Failed to load Vehicle & Trip Management data", "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canView, toast, applyUrlParams]);

  // Run GSAP coordinated workspace entrance strictly once after initial load
  useEffect(() => {
    if (loading || !pageRef.current || hasEnteredRef.current) return;
    hasEnteredRef.current = true;
    const cleanup = playVehicleWorkspaceEntrance(pageRef.current);
    return cleanup;
  }, [loading]);

  // Lightweight background sync for trips + summary + vehicles (never blocks saving/celebration UX)
  const syncTripsInBackground = useCallback(() => {
    if (!canView) return;
    Promise.all([
      api.getVehicles().catch(() => null),
      api.getTrips().catch(() => null),
      api.getTripSummary().catch(() => null),
    ]).then(([vehRes, tripRes, sumRes]) => {
      if (Array.isArray(vehRes)) setVehicles(vehRes);
      if (Array.isArray(tripRes)) setTrips(tripRes);
      if (sumRes && typeof sumRes === "object") setSummary(sumRes);
    });
  }, [canView]);

  const applyTripMutationLocally = useCallback((mutatedTrip, mode = "create") => {
    if (!mutatedTrip) return;
    const todayStr = new Date().toISOString().split("T")[0];

    setTrips((prev) => {
      let next;
      if (mode === "delete") {
        next = prev.filter((t) => t.id !== mutatedTrip.id);
      } else if (mode === "update") {
        next = prev.map((t) => (t.id === mutatedTrip.id ? mutatedTrip : t));
      } else {
        next = [mutatedTrip, ...prev.filter((t) => t.id !== mutatedTrip.id)];
      }

      setSummary({
        totalTrips: next.length,
        todayTrips: next.filter((t) => String(t.trip_date).slice(0, 10) === todayStr).length,
        totalRevenue: next.reduce((s, t) => s + (Number(t.final_amount) || 0), 0),
        pendingPayments: next.reduce((s, t) => s + (Number(t.remaining_balance) || 0), 0),
      });

      return next;
    });

    if (mode === "create" && mutatedTrip.vehicle_id) {
      setVehicles((prev) =>
        prev.map((v) =>
          v.id === mutatedTrip.vehicle_id
            ? {
                ...v,
                trip_count: Number(v.trip_count || 0) + 1,
                total_revenue: Number(v.total_revenue || 0) + Number(mutatedTrip.final_amount || 0),
              }
            : v
        )
      );
    }
  }, []);

  const handleSaveTrip = async (payload) => {
    if (submitting) return;
    if (editingTrip) {
      if (!checkPerm("vehicles", "edit")) return;
    } else if (!checkPerm("vehicles", "create")) {
      return;
    }

    setSubmitting(true);
    try {
      if (editingTrip) {
        const res = await api.updateTrip(editingTrip.id, payload);
        applyTripMutationLocally(res.trip, "update");
        setEditingTrip(null);
        setConfirmMode("updated");
        setConfirmedTrip(res.trip);
        setResetSignal((s) => s + 1);
        setCelebration({
          open: true,
          title: "Trip Updated!",
          headline: fmt(res.trip.final_amount),
          badgeText: res.trip.bill_number,
          subtitle: `Payment status: ${res.trip.payment_status}${res.trip.remaining_balance > 0 ? ` · Balance ${fmt(res.trip.remaining_balance)}` : ""}`,
          trip: res.trip,
          primaryActionLabel: "Open Bill",
          onPrimaryAction: () => handleOpenOrGenerateBill(res.trip),
        });
        syncTripsInBackground();
      } else {
        const res = await api.createTrip({ ...payload, generateBill: false });
        applyTripMutationLocally(res.trip, "create");
        setConfirmMode("created");
        setConfirmedTrip(res.trip);
        setResetSignal((s) => s + 1);
        setCelebration({
          open: true,
          title: "Trip Dispatched!",
          headline: fmt(res.trip.final_amount),
          badgeText: res.trip.bill_number,
          subtitle: `Driver ${res.trip.driver_name} · Status: ${res.trip.payment_status}`,
          trip: res.trip,
          primaryActionLabel: "Generate Bill",
          onPrimaryAction: () => handleOpenOrGenerateBill(res.trip),
        });
        syncTripsInBackground();
      }
    } catch (err) {
      toast(err.message || "Failed to save trip", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAndGenerateBill = async (payload) => {
    if (submitting || !checkPerm("vehicles", "create")) return;
    setSubmitting(true);
    try {
      const res = await api.createTrip({ ...payload, generateBill: true });
      applyTripMutationLocally(res.trip, "create");
      toast("Bill generated successfully", "success");
      setConfirmMode("created");
      setConfirmedTrip(res.trip);
      setResetSignal((s) => s + 1);
      setInvoiceState({
        open: true,
        trip: res.trip,
        payments: res.payments || [],
        justGenerated: true,
      });
      syncTripsInBackground();
    } catch (err) {
      toast(err.message || "Failed to generate bill", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenOrGenerateBill = async (trip) => {
    try {
      const res = await api.generateTripBill(trip.id);
      if (!res.alreadyGenerated) {
        applyTripMutationLocally(res.trip, "update");
        toast("Bill generated successfully", "success");
        syncTripsInBackground();
      }
      setInvoiceState({
        open: true,
        trip: res.trip,
        payments: res.payments || [],
        justGenerated: !res.alreadyGenerated,
      });
    } catch (err) {
      toast(err.message || "Could not open trip bill", "error");
    }
  };

  const handleFetchTripDetail = async (id) => {
    try {
      return await api.getTrip(id);
    } catch (err) {
      toast(err.message || "Failed to fetch trip details", "error");
      return null;
    }
  };

  const handleRecordPayment = async (tripId, body) => {
    if (!checkPerm("vehicles", "edit")) return null;
    try {
      const res = await api.recordTripPayment(tripId, body);
      applyTripMutationLocally(res.trip, "update");
      syncTripsInBackground();
      setCelebration({
        open: true,
        title: "Payment Recorded!",
        headline: fmt(body.amount),
        badgeText: res.trip.payment_status,
        subtitle:
          res.trip.remaining_balance > 0
            ? `Remaining balance: ${fmt(res.trip.remaining_balance)}`
            : "Trip balance fully settled",
        trip: res.trip,
        primaryActionLabel: "Open Bill",
        onPrimaryAction: () => handleOpenOrGenerateBill(res.trip),
      });
      return res;
    } catch (err) {
      toast(err.message || "Failed to record payment", "error");
      return null;
    }
  };

  const handleDeleteTrip = async (id) => {
    if (!checkPerm("vehicles", "delete")) return;
    try {
      await api.deleteTrip(id);
      applyTripMutationLocally({ id }, "delete");
      toast("Trip deleted", "success");
      if (editingTrip?.id === id) setEditingTrip(null);
      if (confirmedTrip?.id === id) setConfirmedTrip(null);
      syncTripsInBackground();
    } catch (err) {
      toast(err.message || "Failed to delete trip", "error");
    }
  };

  const handleEditTrip = (trip) => {
    if (!checkPerm("vehicles", "edit")) return;
    setConfirmedTrip(null);
    setEditingTrip(trip);
    setMobileSection("dispatch");
    formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCreateVehicle = async (payload) => {
    if (!checkPerm("vehicles", "manage_fleet")) return;
    try {
      await api.createVehicle(payload);
      toast("Vehicle added to fleet", "success");
      await loadAll();
    } catch (err) {
      toast(err.message || "Failed to add vehicle", "error");
    }
  };

  const handleUpdateVehicle = async (id, payload) => {
    if (!checkPerm("vehicles", "manage_fleet")) return;
    try {
      await api.updateVehicle(id, payload);
      toast("Vehicle updated", "success");
      await loadAll();
    } catch (err) {
      toast(err.message || "Failed to update vehicle", "error");
    }
  };

  if (!canView) {
    return (
      <main className="container mx-auto px-4 sm:px-6 md:px-12 py-16 text-center">
        <h1 className="font-display text-3xl text-[var(--fg)] mb-2">Access Restricted</h1>
        <p className="font-mono text-xs text-[var(--fg-muted)]">
          You do not have permission to view Vehicle & Trip Management.
        </p>
      </main>
    );
  }

  return (
    <main ref={pageRef} className="container mx-auto px-3 sm:px-6 md:px-12 flex flex-col gap-4 sm:gap-10">
      {/* Page Header */}
      <header className="flex items-center sm:items-end justify-between gap-3 border-b border-[var(--border)] pb-4 sm:pb-7">
        <div className="min-w-0">
          <h1
            data-gsap-hero-title
            className="font-display tracking-tight text-[var(--fg)] leading-tight"
            style={{ fontSize: "clamp(1.65rem, 5.5vw, 3.25rem)" }}
          >
            Vehicle & Trip Management
          </h1>
          <p className="hidden sm:block font-mono text-xs uppercase tracking-widest text-[var(--fg-muted)] mt-2">
            Dispatch trips · Flexible billing · Instant printable invoices
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAll({ silent: false })}
          disabled={loading}
          aria-label="Refresh vehicle data"
          className="inline-flex items-center justify-center gap-2 px-3 sm:px-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-[10px] sm:text-xs uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors shrink-0 cursor-pointer"
          style={{ minHeight: "40px", minWidth: "40px" }}
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      {/* Summary Metrics Strip */}
      <section data-gsap-stage className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {[
          { label: "Total Trips", value: String(summary.totalTrips), icon: <CarFront size={14} />, accent: "text-[var(--fg)]" },
          { label: "Today's Trips", value: String(summary.todayTrips), icon: <Clock size={14} />, accent: "text-blue-500" },
          { label: "Trip Revenue", value: fmt(summary.totalRevenue), icon: <Activity size={14} />, accent: "text-emerald-500" },
          { label: "Pending Balance", value: fmt(summary.pendingPayments), icon: <Wallet size={14} />, accent: summary.pendingPayments > 0 ? "text-amber-500" : "text-emerald-500" },
        ].map((card) => (
          <div
            key={card.label}
            data-gsap-metric
            className="rounded-xl sm:rounded-2xl border border-[var(--border)] bg-white dark:bg-[#111] p-3 sm:p-5 shadow-sm flex flex-col gap-1 sm:gap-2"
          >
            <div className="flex items-center justify-between text-[var(--fg-muted)]">
              <span className="font-mono text-[9px] sm:text-[10px] uppercase tracking-widest truncate">{card.label}</span>
              <span className="opacity-50 shrink-0">{card.icon}</span>
            </div>
            {loading ? (
              <Skeleton className="h-7 sm:h-8 w-20 sm:w-24" />
            ) : (
              <div className={`font-mono text-base sm:text-2xl font-medium tracking-tight ${card.accent}`}>
                {card.value}
              </div>
            )}
          </div>
        ))}
      </section>

      {/* Mobile Workspace Switcher (keeps mobile clean & short while desktop shows both sections) */}
      <div className="md:hidden grid grid-cols-2 gap-1.5 p-1 rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.03]">
        <button
          type="button"
          onClick={() => setMobileSection("dispatch")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-mono text-[11px] uppercase tracking-widest transition-all ${
            mobileSection === "dispatch"
              ? "bg-[var(--fg)] text-[var(--bg)] font-medium shadow-sm"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
          style={{ minHeight: "42px" }}
        >
          <Plus size={13} />
          <span>{editingTrip ? "Edit Trip" : "Dispatch"}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileSection("history")}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-mono text-[11px] uppercase tracking-widest transition-all ${
            mobileSection === "history"
              ? "bg-[var(--fg)] text-[var(--bg)] font-medium shadow-sm"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
          style={{ minHeight: "42px" }}
        >
          <History size={13} />
          <span>Trips ({trips.length})</span>
        </button>
      </div>

      {/* Post-Creation Confirmation Card (shows quietly after celebration closes) */}
      <TripConfirmationBanner
        trip={!celebration.open ? confirmedTrip : null}
        mode={confirmMode}
        onGenerateBill={handleOpenOrGenerateBill}
        onCreateAnother={() => {
          setConfirmedTrip(null);
          setEditingTrip(null);
          setMobileSection("dispatch");
          setResetSignal((s) => s + 1);
          formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onDismiss={() => setConfirmedTrip(null)}
      />

      {/* Trip Entry Workbench */}
      {(canCreate || editingTrip) && (
        <section
          ref={formSectionRef}
          data-gsap-stage
          className={mobileSection === "dispatch" ? "block" : "hidden md:block"}
        >
          {loading ? (
            <Skeleton className="h-[420px] sm:h-[480px] w-full rounded-3xl" />
          ) : (
            <TripForm
              key={`${editingTrip?.id || "new"}-${formPrefill?.customerId || ""}-${formPrefill?.seasonId || ""}-${resetSignal}`}
              vehicles={vehicles}
              customers={customers}
              staff={staff}
              seasons={seasons}
              prefill={formPrefill}
              editingTrip={editingTrip}
              onCancelEdit={() => setEditingTrip(null)}
              onSaveTrip={handleSaveTrip}
              onSaveAndGenerateBill={handleSaveAndGenerateBill}
              onManageFleet={() => setFleetModalOpen(true)}
              canManageFleet={canManageFleet}
              submitting={submitting}
            />
          )}
        </section>
      )}

      {/* Trip History & Management */}
      <div
        data-gsap-stage
        className={mobileSection === "history" || !(canCreate || editingTrip) ? "block" : "hidden md:block"}
      >
        <TripHistory
          key={historyFilters ? JSON.stringify(historyFilters) : "default"}
          trips={trips}
          vehicles={vehicles}
          seasons={seasons}
          initialFilters={historyFilters}
          loading={loading}
          onEditTrip={handleEditTrip}
          onOpenBill={handleOpenOrGenerateBill}
          onRecordPayment={handleRecordPayment}
          onDeleteTrip={handleDeleteTrip}
          onFetchTripDetail={handleFetchTripDetail}
          canEdit={canEdit}
          canDelete={canDelete}
        />
      </div>

      {/* Cinematic Bill Modal */}
      <TripInvoiceModal
        isOpen={invoiceState.open}
        onClose={() => setInvoiceState((p) => ({ ...p, open: false }))}
        trip={invoiceState.trip}
        payments={invoiceState.payments}
        justGenerated={invoiceState.justGenerated}
      />

      {/* Fleet Manager Modal */}
      <FleetManagerModal
        isOpen={fleetModalOpen}
        onClose={() => setFleetModalOpen(false)}
        vehicles={vehicles}
        staff={staff}
        onCreateVehicle={handleCreateVehicle}
        onUpdateVehicle={handleUpdateVehicle}
      />

      {/* Paytm + Duolingo Hero Celebration */}
      <SuccessCelebrationModal
        isOpen={celebration.open}
        onClose={() => setCelebration((p) => ({ ...p, open: false }))}
        title={celebration.title}
        headline={celebration.headline}
        subtitle={celebration.subtitle}
        badgeText={celebration.badgeText}
        trip={celebration.trip}
        primaryActionLabel={celebration.primaryActionLabel}
        onPrimaryAction={celebration.onPrimaryAction}
      />
    </main>
  );
}
