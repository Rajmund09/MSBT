"use client";

import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from "react";
import {
  MapPin, ArrowRight, Calendar, Clock, Users, FileText,
  ChevronDown, Check, Sparkles, Receipt, Save, X, Wallet, Calculator, UserCheck,
  LocateFixed, Navigation, RefreshCw, Repeat
} from "lucide-react";
import { api } from "@/utils/api";
import { useToast } from "@/components/ui/Toast";
import { FormField, Input, Textarea } from "@/components/ui/index";
import VehicleSelector from "./VehicleSelector";
import { captureFlipState, playFlipTransition, prefersReducedMotion, gsap } from "@/utils/vehicleMotion";

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const getCurrentTimeHHMM = () => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};

const getTodayDate = () => new Date().toISOString().split("T")[0];

const PRICING_OPTIONS = [
  { id: "fixed", label: "Fixed Trip Amount", shortLabel: "Fixed", desc: "Enter agreed lump-sum fare" },
  { id: "per_km", label: "Per Kilometer", shortLabel: "Per KM", desc: "Distance × rate per km" },
  { id: "custom", label: "Custom Amount", shortLabel: "Custom", desc: "Manually negotiated fare" },
];

const PAYMENT_METHODS = ["Cash", "UPI", "Bank Transfer", "Cheque"];

export default function TripForm({
  vehicles = [],
  customers = [],
  staff = [],
  seasons = [],
  prefill = null,
  editingTrip = null,
  onCancelEdit,
  onSaveTrip,
  onSaveAndGenerateBill,
  onManageFleet,
  canManageFleet = false,
  submitting = false,
}) {
  const toast = useToast();
  const pricingTabsRef = useRef(null);
  const pricingFlipRef = useRef(null);
  const optionalDrawerRef = useRef(null);
  const distanceInputRef = useRef(null);

  const defaultVehicle = vehicles.find((v) => v.status !== "inactive") || vehicles[0];

  const buildInitialForm = (trip = null) => {
    if (trip) {
      return {
        customerName: trip.customer_name || "",
        customerId: trip.customer_id || "",
        seasonId: trip.season_id || "",
        vehicleId: trip.vehicle_id || defaultVehicle?.id || "",
        tripDate: trip.trip_date ? String(trip.trip_date).slice(0, 10) : getTodayDate(),
        driverName: trip.driver_name || "Damru",
        driverUserId: trip.driver_user_id || "",
        fromLocation: trip.from_location || "",
        toLocation: trip.to_location || "",
        tripTime: trip.trip_time || getCurrentTimeHHMM(),
        passengerCount: trip.passenger_count !== null && trip.passenger_count !== undefined ? String(trip.passenger_count) : "",
        notes: trip.notes || "",
        pricingType: trip.pricing_type || "fixed",
        distanceKm: trip.distance_km !== null && trip.distance_km !== undefined ? String(trip.distance_km) : "",
        ratePerKm: trip.rate_per_km !== null && trip.rate_per_km !== undefined ? String(trip.rate_per_km) : "",
        finalAmount: trip.final_amount !== null && trip.final_amount !== undefined ? String(trip.final_amount) : "",
        amountPaid: trip.amount_paid !== null && trip.amount_paid !== undefined ? String(trip.amount_paid) : "0",
        paymentMethod: trip.payment_method || "",
      };
    }
    return {
      customerName: prefill?.customerName || "",
      customerId: prefill?.customerId || "",
      seasonId: prefill?.seasonId || "",
      vehicleId: defaultVehicle?.id || "",
      tripDate: prefill?.tripDate || getTodayDate(),
      driverName: prefill?.driverName || defaultVehicle?.default_driver || "Damru",
      driverUserId: prefill?.driverUserId || defaultVehicle?.default_driver_user_id || "",
      fromLocation: "",
      toLocation: "",
      tripTime: getCurrentTimeHHMM(),
      passengerCount: "",
      notes: "",
      pricingType: "fixed",
      distanceKm: "",
      ratePerKm: "",
      finalAmount: "",
      amountPaid: "0",
      paymentMethod: "",
    };
  };

  const [form, setForm] = useState(() => buildInitialForm(editingTrip));
  const [driverManuallyEdited, setDriverManuallyEdited] = useState(!!(editingTrip || prefill?.driverName));
  const [finalAmountOverridden, setFinalAmountOverridden] = useState(false);
  const [showOptional, setShowOptional] = useState(
    !!((editingTrip && (editingTrip.passenger_count || editingTrip.notes || editingTrip.trip_time || editingTrip.season_id)) || prefill?.seasonId)
  );
  const [showCustomerMatches, setShowCustomerMatches] = useState(false);
  const [showDriverMatches, setShowDriverMatches] = useState(false);
  const [errors, setErrors] = useState({});

  // Optional GPS & Auto-Distance state
  const [originCoords, setOriginCoords] = useState(null);
  const [destCoords, setDestCoords] = useState(null);
  const [locatingOrigin, setLocatingOrigin] = useState(false);
  const [calculatingDistance, setCalculatingDistance] = useState(false);
  const [isRoundTrip, setIsRoundTrip] = useState(false);
  const [routeEstimate, setRouteEstimate] = useState(null);
  const [distanceHint, setDistanceHint] = useState("");
  const [fromSuggestions, setFromSuggestions] = useState([]);
  const [toSuggestions, setToSuggestions] = useState([]);
  const [activePlaceField, setActivePlaceField] = useState(null);

  useEffect(() => {
    const query =
      activePlaceField === "from"
        ? form.fromLocation.trim()
        : activePlaceField === "to"
        ? form.toLocation.trim()
        : "";
    if (!activePlaceField || query.length < 2) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .searchPlaces(query)
        .then((rows) => {
          if (cancelled || !Array.isArray(rows)) return;
          if (activePlaceField === "from") setFromSuggestions(rows);
          else setToSuggestions(rows);
        })
        .catch(() => {});
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activePlaceField, form.fromLocation, form.toLocation]);

  const effectiveVehicleId = form.vehicleId || defaultVehicle?.id || "";
  const effectiveDriverName =
    driverManuallyEdited || editingTrip
      ? form.driverName
      : (vehicles.find((v) => String(v.id) === String(effectiveVehicleId))?.default_driver || form.driverName || "Damru");

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => String(v.id) === String(effectiveVehicleId)) || null,
    [vehicles, effectiveVehicleId]
  );

  // Auto-calculate Per-KM amount when not manually overridden
  const calculatedPerKm = useMemo(() => {
    if (form.pricingType !== "per_km") return 0;
    const dist = parseFloat(form.distanceKm);
    const rate = parseFloat(form.ratePerKm);
    if (Number.isNaN(dist) || Number.isNaN(rate) || dist <= 0 || rate < 0) return 0;
    return Math.round(dist * rate * 100) / 100;
  }, [form.pricingType, form.distanceKm, form.ratePerKm]);

  const effectiveFinalAmount =
    form.pricingType === "per_km" && !finalAmountOverridden
      ? (calculatedPerKm > 0 ? String(calculatedPerKm) : "")
      : form.finalAmount;

  // Payment calculations
  const numericFinal = Math.max(0, Math.round((parseFloat(effectiveFinalAmount) || 0) * 100) / 100);
  const numericPaid = Math.max(0, Math.round((parseFloat(form.amountPaid) || 0) * 100) / 100);
  const remainingBalance = Math.max(0, Math.round((numericFinal - numericPaid) * 100) / 100);

  const derivedPaymentStatus = useMemo(() => {
    if (numericPaid > numericFinal && numericFinal > 0) return "Overpaid";
    if (numericFinal === 0 && effectiveFinalAmount === "") return "Unpaid";
    if (numericFinal >= 0 && numericPaid >= numericFinal && effectiveFinalAmount !== "") return "Paid";
    if (numericPaid > 0 && remainingBalance > 0) return "Partial";
    return "Unpaid";
  }, [numericFinal, numericPaid, remainingBalance, effectiveFinalAmount]);

  // Essential fields completion progress (Duolingo-style crisp feedback)
  const completionChecks = useMemo(() => {
    const items = [
      { key: "customer", ok: !!form.customerName.trim() },
      { key: "vehicle", ok: !!effectiveVehicleId },
      { key: "date", ok: !!form.tripDate },
      { key: "driver", ok: !!effectiveDriverName.trim() },
      { key: "journey", ok: !!form.fromLocation.trim() && !!form.toLocation.trim() },
      { key: "amount", ok: effectiveFinalAmount !== "" && !Number.isNaN(parseFloat(effectiveFinalAmount)) && parseFloat(effectiveFinalAmount) >= 0 },
    ];
    const done = items.filter((i) => i.ok).length;
    return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
  }, [form, effectiveVehicleId, effectiveDriverName, effectiveFinalAmount]);

  // Customer directory quick suggestions
  const customerSuggestions = useMemo(() => {
    const q = form.customerName.trim().toLowerCase();
    if (!q || !showCustomerMatches) return [];
    return customers
      .filter((c) => c.status !== "inactive" && c.name.toLowerCase().includes(q))
      .slice(0, 5);
  }, [customers, form.customerName, showCustomerMatches]);

  // Staff directory driver suggestions
  const driverSuggestions = useMemo(() => {
    if (!showDriverMatches || staff.length === 0) return [];
    const activeStaff = staff.filter((u) => u.status === "active");
    const q = String(effectiveDriverName || "").trim().toLowerCase();
    if (!q) return activeStaff.slice(0, 6);
    const filtered = activeStaff.filter((u) => {
      const fn = String(u.full_name || "").toLowerCase();
      const un = String(u.username || "").toLowerCase();
      return fn.includes(q) || un.includes(q);
    });
    return (filtered.length > 0 ? filtered : activeStaff).slice(0, 6);
  }, [staff, effectiveDriverName, showDriverMatches]);

  // Animate pricing mode tab highlight with GSAP Flip
  const handlePricingTypeChange = (nextType) => {
    if (pricingTabsRef.current && !prefersReducedMotion()) {
      const els = pricingTabsRef.current.querySelectorAll("[data-pricing-pill]");
      pricingFlipRef.current = captureFlipState(els);
    }
    setFinalAmountOverridden(false);
    setForm((prev) => ({
      ...prev,
      pricingType: nextType,
    }));
    setErrors((prev) => ({ ...prev, distanceKm: undefined, ratePerKm: undefined, finalAmount: undefined }));

    // Quick auto-calc if user switches to Per Kilometer with From & To already entered
    if (nextType === "per_km" && !form.distanceKm && (form.fromLocation.trim() || originCoords) && form.toLocation.trim()) {
      handleCalculateDistance({ silent: true });
    }
  };

  const readGeolocation = (options) =>
    new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, approximate: false }),
        (err) => reject(err),
        options
      );
    });

  const getBrowserCoordinates = async () => {
    const canGeo = typeof navigator !== "undefined" && Boolean(navigator.geolocation);

    if (canGeo) {
      try {
        // Fast OS/Wi-Fi or cached GPS attempt first, avoiding long high-accuracy locks on laptops
        return await readGeolocation({ enableHighAccuracy: false, timeout: 4500, maximumAge: 300000 });
      } catch (err) {
        if (err?.code === 1) {
          throw new Error("Location permission blocked in browser. Allow access or type From manually.");
        }
        try {
          return await readGeolocation({ enableHighAccuracy: true, timeout: 4500, maximumAge: 180000 });
        } catch (err2) {
          if (err2?.code === 1) {
            throw new Error("Location permission blocked in browser. Allow access or type From manually.");
          }
        }
      }
    }

    // Fallback when OS/browser location services time out or are disabled (e.g. desktop PCs)
    const approx = await api.getApproxLocation();
    return {
      lat: approx.lat,
      lon: approx.lon,
      label: approx.label,
      approximate: true,
    };
  };

  const pulseDistanceInput = () => {
    if (distanceInputRef.current && !prefersReducedMotion()) {
      gsap.fromTo(
        distanceInputRef.current,
        { scale: 0.97 },
        { scale: 1, duration: 0.3, ease: "back.out(1.8)" }
      );
    }
  };

  const handleCalculateDistance = async ({
    coordsOverride = null,
    destCoordsOverride = null,
    fromLabelOverride = null,
    toLabelOverride = null,
    roundTripOverride = null,
    silent = false,
  } = {}) => {
    const activeCoords = coordsOverride || originCoords;
    const activeDestCoords = destCoordsOverride || destCoords;
    const fromText = fromLabelOverride !== null ? fromLabelOverride : form.fromLocation.trim();
    const toText = toLabelOverride !== null ? toLabelOverride : form.toLocation.trim();
    const roundFlag = roundTripOverride !== null ? roundTripOverride : isRoundTrip;

    if (!activeCoords && !fromText) {
      const msg = "Enter a starting location (From) or tap Use Current Location.";
      setDistanceHint(msg);
      if (!silent) toast(msg, "warning");
      return;
    }
    if (!activeDestCoords && !toText) {
      const msg = "Enter a destination (To) to calculate distance.";
      setDistanceHint(msg);
      if (!silent) toast(msg, "warning");
      return;
    }

    setCalculatingDistance(true);
    setDistanceHint("");
    try {
      const params = {
        to: toText,
        roundTrip: roundFlag ? "true" : "false",
      };
      if (activeCoords) {
        params.fromLat = activeCoords.lat;
        params.fromLon = activeCoords.lon;
        if (fromText) params.from = fromText;
      } else {
        params.from = fromText;
      }
      if (activeDestCoords) {
        params.toLat = activeDestCoords.lat;
        params.toLon = activeDestCoords.lon;
      }

      const res = await api.estimateTripDistance(params);
      setRouteEstimate(res);
      setDistanceHint(res.fallbackNote || "");
      setFinalAmountOverridden(false);
      setForm((prev) => ({
        ...prev,
        distanceKm: String(res.distanceKm),
      }));
      setErrors((prev) => ({ ...prev, distanceKm: undefined }));
      pulseDistanceInput();
      if (!silent) {
        toast(`Distance set: ${res.distanceKm} km${res.roundTrip ? " (Round trip)" : ""}`, "success");
      }
    } catch (err) {
      const msg = err.message || "Could not locate route. Enter distance manually.";
      setDistanceHint(msg);
      if (!silent) toast(msg, "warning");
    } finally {
      setCalculatingDistance(false);
    }
  };

  const handleUseCurrentLocation = async ({ alsoCalculateDistance = false } = {}) => {
    if (locatingOrigin) return;
    setLocatingOrigin(true);
    try {
      const coords = await getBrowserCoordinates();
      let resolvedLabel = coords.label;
      if (!resolvedLabel) {
        const geo = await api.reverseGeocode(coords.lat, coords.lon);
        resolvedLabel = geo?.label || `Current Location (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`;
      }

      const nextOriginCoords = { lat: coords.lat, lon: coords.lon };
      setOriginCoords(nextOriginCoords);
      setForm((prev) => ({
        ...prev,
        fromLocation: resolvedLabel,
      }));
      setErrors((prev) => ({ ...prev, fromLocation: undefined }));

      if (alsoCalculateDistance && form.toLocation.trim()) {
        await handleCalculateDistance({
          coordsOverride: nextOriginCoords,
          fromLabelOverride: resolvedLabel,
          silent: false,
        });
      } else if (form.pricingType === "per_km" && form.toLocation.trim()) {
        await handleCalculateDistance({
          coordsOverride: nextOriginCoords,
          fromLabelOverride: resolvedLabel,
          silent: true,
        });
      } else {
        toast(
          coords.approximate
            ? `Approx area set: ${resolvedLabel} (edit if needed)`
            : `Current location set: ${resolvedLabel}`,
          "success"
        );
      }
    } catch (err) {
      toast(err.message || "Unable to fetch current location", "warning");
    } finally {
      setLocatingOrigin(false);
    }
  };

  const handleToggleRoundTrip = () => {
    const nextRound = !isRoundTrip;
    setIsRoundTrip(nextRound);
    setFinalAmountOverridden(false);

    if (routeEstimate?.oneWayKm) {
      const nextKm = Math.round((nextRound ? routeEstimate.oneWayKm * 2 : routeEstimate.oneWayKm) * 10) / 10;
      setRouteEstimate((prev) => ({
        ...prev,
        roundTrip: nextRound,
        distanceKm: nextKm,
      }));
      setForm((prev) => ({ ...prev, distanceKm: String(nextKm) }));
      pulseDistanceInput();
    } else if (form.distanceKm && !Number.isNaN(parseFloat(form.distanceKm))) {
      const current = parseFloat(form.distanceKm);
      const nextKm = Math.round((nextRound ? current * 2 : current / 2) * 10) / 10;
      setForm((prev) => ({ ...prev, distanceKm: String(nextKm) }));
      pulseDistanceInput();
    }
  };

  useLayoutEffect(() => {
    if (pricingFlipRef.current) {
      playFlipTransition(pricingFlipRef.current, { duration: 0.3, ease: "power3.out" });
      pricingFlipRef.current = null;
    }
  }, [form.pricingType]);

  // Smooth GSAP reveal for optional drawer
  useLayoutEffect(() => {
    if (!optionalDrawerRef.current || prefersReducedMotion()) return;
    if (showOptional) {
      gsap.fromTo(
        optionalDrawerRef.current,
        { opacity: 0, y: -8 },
        { opacity: 1, y: 0, duration: 0.28, ease: "power2.out" }
      );
    }
  }, [showOptional]);

  const handleVehicleSelect = (vehicle) => {
    setForm((prev) => ({
      ...prev,
      vehicleId: vehicle.id,
      driverName: driverManuallyEdited ? prev.driverName : (vehicle.default_driver || "Damru"),
      driverUserId: driverManuallyEdited ? prev.driverUserId : (vehicle.default_driver_user_id || ""),
    }));
    setErrors((prev) => ({ ...prev, vehicleId: undefined }));
  };

  const validate = () => {
    const e = {};
    if (!form.customerName.trim()) e.customerName = "Customer name is required";
    if (!effectiveVehicleId) e.vehicleId = "Select a vehicle";
    if (!form.tripDate) e.tripDate = "Trip date is required";
    if (!effectiveDriverName.trim()) e.driverName = "Driver name is required";
    if (!form.fromLocation.trim()) e.fromLocation = "Starting location is required";
    if (!form.toLocation.trim()) e.toLocation = "Destination is required";

    if (form.pricingType === "per_km") {
      const dist = parseFloat(form.distanceKm);
      const rate = parseFloat(form.ratePerKm);
      if (!form.distanceKm || Number.isNaN(dist) || dist <= 0) {
        e.distanceKm = "Enter valid distance (> 0 km)";
      }
      if (form.ratePerKm === "" || Number.isNaN(rate) || rate < 0) {
        e.ratePerKm = "Enter applicable rate per km";
      }
    }

    const finalVal = parseFloat(effectiveFinalAmount);
    if (effectiveFinalAmount === "" || Number.isNaN(finalVal) || finalVal < 0) {
      e.finalAmount = "Enter valid final trip amount";
    }

    const paidVal = parseFloat(form.amountPaid || "0");
    if (Number.isNaN(paidVal) || paidVal < 0) {
      e.amountPaid = "Amount paid cannot be negative";
    } else if (!Number.isNaN(finalVal) && paidVal > finalVal) {
      e.amountPaid = "Amount paid cannot exceed total amount";
    }

    if (form.passengerCount !== "") {
      const pCount = parseInt(form.passengerCount, 10);
      if (Number.isNaN(pCount) || pCount < 1) {
        e.passengerCount = "Must be at least 1 passenger";
      }
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const buildPayload = () => ({
    customerName: form.customerName.trim(),
    customerId: form.customerId || null,
    seasonId: form.seasonId || null,
    vehicleId: effectiveVehicleId,
    driverName: effectiveDriverName.trim() || "Damru",
    driverUserId: form.driverUserId || null,
    tripDate: form.tripDate,
    tripTime: form.tripTime || getCurrentTimeHHMM(),
    fromLocation: form.fromLocation.trim(),
    toLocation: form.toLocation.trim(),
    passengerCount: form.passengerCount !== "" ? parseInt(form.passengerCount, 10) : null,
    pricingType: form.pricingType,
    distanceKm: form.pricingType === "per_km" ? parseFloat(form.distanceKm) : null,
    ratePerKm: form.pricingType === "per_km" ? parseFloat(form.ratePerKm) : null,
    finalAmount: parseFloat(effectiveFinalAmount),
    amountPaid: parseFloat(form.amountPaid || "0"),
    paymentMethod: form.paymentMethod || null,
    notes: form.notes.trim() || null,
  });

  const handleAction = async (mode, evt) => {
    if (evt) evt.preventDefault();
    if (submitting) return;
    if (!validate()) return;

    const payload = buildPayload();
    if (mode === "bill" && onSaveAndGenerateBill) {
      await onSaveAndGenerateBill(payload);
    } else if (onSaveTrip) {
      await onSaveTrip(payload);
    }
  };

  const statusBadgeStyle =
    derivedPaymentStatus === "Paid"
      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
      : derivedPaymentStatus === "Partial"
      ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
      : derivedPaymentStatus === "Overpaid"
      ? "bg-red-500/15 text-red-400 border-red-500/30"
      : "bg-red-500/10 text-red-400 border-red-500/20";

  return (
    <form
      onSubmit={(e) => handleAction(editingTrip ? "save" : "bill", e)}
      className="rounded-2xl sm:rounded-3xl border border-[var(--border)] bg-white dark:bg-[#111] shadow-sm p-3.5 sm:p-8 flex flex-col gap-4 sm:gap-7"
    >
      {/* Top Workbench Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5 sm:pb-5">
        <div className="min-w-0">
          {editingTrip && (
            <p className="font-mono text-[10px] uppercase tracking-widest text-amber-500 mb-0.5">
              Editing {editingTrip.bill_number}
            </p>
          )}
          <h2 className="font-display text-xl sm:text-3xl text-[var(--fg)] tracking-tight truncate">
            {editingTrip ? "Update Trip & Billing" : "Create a New Trip"}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          {/* Compact mobile completion readout */}
          <span
            className={`sm:hidden font-mono text-[11px] tabular-nums tracking-wider ${
              completionChecks.done === completionChecks.total
                ? "text-emerald-500 font-medium"
                : "text-[var(--fg-muted)]"
            }`}
          >
            {completionChecks.done}/{completionChecks.total}
          </span>

          {/* Desktop progress readout */}
          <div className="hidden sm:flex flex-col items-end gap-1.5 min-w-[140px]">
            <div className="flex items-center justify-between w-full font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
              <span>Readiness</span>
              <span className={completionChecks.done === completionChecks.total ? "text-emerald-500 font-medium" : "text-[var(--fg)]"}>
                {completionChecks.done}/{completionChecks.total}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[var(--fg)]/[0.08] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  completionChecks.done === completionChecks.total ? "bg-emerald-500" : "bg-[var(--fg)]"
                }`}
                style={{ width: `${completionChecks.percent}%` }}
              />
            </div>
          </div>

          {editingTrip && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--fg)]/5 font-mono text-[10px] sm:text-xs uppercase tracking-widest transition-colors"
            >
              <X size={14} /> <span className="hidden sm:inline">Cancel</span>
            </button>
          )}
        </div>
      </div>

      {/* 1. Vehicle Selection */}
      <VehicleSelector
        vehicles={vehicles}
        selectedId={effectiveVehicleId}
        onSelect={handleVehicleSelect}
        onManageFleet={onManageFleet}
        canManageFleet={canManageFleet}
        error={errors.vehicleId}
      />

      {/* 2. Essential Fields Grid (2-col paired Driver + Date on mobile for compact viewport) */}
      <div className="grid grid-cols-2 md:grid-cols-12 gap-3 sm:gap-5">
        {/* Customer Name */}
        <div className="col-span-2 md:col-span-5 relative">
          <FormField label="Customer Name" error={errors.customerName} required>
            <div className="relative">
              <Input
                placeholder="Who booked the vehicle?"
                value={form.customerName}
                onFocus={() => setShowCustomerMatches(true)}
                onBlur={() => setTimeout(() => setShowCustomerMatches(false), 160)}
                onChange={(e) => {
                  setForm((p) => ({ ...p, customerName: e.target.value, customerId: "" }));
                  setShowCustomerMatches(true);
                  setErrors((p) => ({ ...p, customerName: undefined }));
                }}
                error={!!errors.customerName}
                className="pr-9"
              />
              {form.customerName.trim() && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none">
                  <Check size={14} />
                </span>
              )}
            </div>
          </FormField>

          {/* Optional ERP Customer Quick-Pick Dropdown */}
          {customerSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl overflow-hidden">
              <div className="px-3 py-1.5 border-b border-[var(--border)] font-mono text-[9px] uppercase tracking-widest text-[var(--fg-muted)]">
                Existing Customers
              </div>
              {customerSuggestions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setForm((p) => ({ ...p, customerName: c.name, customerId: c.id }));
                    setShowCustomerMatches(false);
                    setErrors((p) => ({ ...p, customerName: undefined }));
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-[var(--fg)]/5 flex items-center justify-between font-mono text-xs transition-colors"
                >
                  <span className="text-[var(--fg)] font-medium">{c.name}</span>
                  <span className="text-[var(--fg-muted)] text-[10px]">{c.village}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Driver Name (Staff Directory + Custom) */}
        <div className="col-span-1 md:col-span-4 relative">
          <FormField label="Driver" error={errors.driverName} required>
            <div className="relative">
              <Input
                placeholder="Damru"
                value={effectiveDriverName}
                onFocus={() => setShowDriverMatches(true)}
                onBlur={() => setTimeout(() => setShowDriverMatches(false), 160)}
                onChange={(e) => {
                  setDriverManuallyEdited(true);
                  setShowDriverMatches(true);
                  setForm((p) => ({ ...p, driverName: e.target.value, driverUserId: "" }));
                  setErrors((p) => ({ ...p, driverName: undefined }));
                }}
                error={!!errors.driverName}
                className="pr-14"
              />
              {effectiveDriverName !== "Damru" && (
                <button
                  type="button"
                  onClick={() => {
                    setDriverManuallyEdited(false);
                    setForm((p) => ({
                      ...p,
                      driverName: selectedVehicle?.default_driver || "Damru",
                      driverUserId: selectedVehicle?.default_driver_user_id || "",
                    }));
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-[var(--fg)]/[0.06] hover:bg-[var(--fg)]/[0.12] font-mono text-[10px] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
                  style={{ minHeight: "24px", minWidth: "auto" }}
                >
                  Reset
                </button>
              )}
            </div>
          </FormField>

          {driverSuggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl overflow-hidden">
              <div className="px-3 py-1.5 border-b border-[var(--border)] font-mono text-[9px] uppercase tracking-widest text-[var(--fg-muted)] flex items-center gap-1.5">
                <UserCheck size={10} /> Staff Directory
              </div>
              {driverSuggestions.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setDriverManuallyEdited(true);
                    setForm((p) => ({
                      ...p,
                      driverName: u.full_name || u.username,
                      driverUserId: u.id,
                    }));
                    setShowDriverMatches(false);
                    setErrors((p) => ({ ...p, driverName: undefined }));
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[var(--fg)]/5 flex items-center justify-between gap-2 font-mono text-xs transition-colors"
                >
                  <span className="text-[var(--fg)] font-medium truncate">{u.full_name || u.username}</span>
                  <span className="text-[var(--fg-muted)] text-[9px] uppercase shrink-0">{u.role}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Trip Date */}
        <div className="col-span-1 md:col-span-3">
          <FormField label="Date" error={errors.tripDate} required>
            <Input
              type="date"
              value={form.tripDate}
              onChange={(e) => {
                setForm((p) => ({ ...p, tripDate: e.target.value }));
                setErrors((p) => ({ ...p, tripDate: undefined }));
              }}
              error={!!errors.tripDate}
            />
          </FormField>
        </div>
      </div>

      {/* 3. Journey Details: From -> To */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-3 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
          <div className="flex items-center gap-1.5 sm:gap-2 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
            <MapPin size={12} />
            <span>Journey Route</span>
          </div>
          <button
            type="button"
            onClick={() => handleUseCurrentLocation({ alsoCalculateDistance: form.pricingType === "per_km" && !!form.toLocation.trim() })}
            disabled={locatingOrigin}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors disabled:opacity-50 cursor-pointer"
            style={{ minHeight: "30px" }}
          >
            {locatingOrigin ? <RefreshCw size={11} className="animate-spin" /> : <LocateFixed size={11} />}
            <span className="sm:hidden">{locatingOrigin ? "GPS…" : "Use GPS"}</span>
            <span className="hidden sm:inline">{locatingOrigin ? "Locating…" : "Use Current Location"}</span>
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-end">
          <div className="relative">
            <FormField label="From (Starting Location)" error={errors.fromLocation} required>
              <Input
                placeholder="e.g. Jatani, Khordha"
                value={form.fromLocation}
                onFocus={() => setActivePlaceField("from")}
                onBlur={() => setTimeout(() => setActivePlaceField((f) => (f === "from" ? null : f)), 180)}
                onChange={(e) => {
                  setOriginCoords(null);
                  setRouteEstimate(null);
                  setDistanceHint("");
                  setActivePlaceField("from");
                  setForm((p) => ({ ...p, fromLocation: e.target.value }));
                  setErrors((p) => ({ ...p, fromLocation: undefined }));
                }}
                error={!!errors.fromLocation}
              />
            </FormField>
            {activePlaceField === "from" && fromSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl overflow-hidden">
                {fromSuggestions.map((item, idx) => (
                  <button
                    key={`${item.lat}-${item.lon}-${idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const coords = { lat: item.lat, lon: item.lon };
                      setOriginCoords(coords);
                      setForm((p) => ({ ...p, fromLocation: item.label }));
                      setFromSuggestions([]);
                      setActivePlaceField(null);
                      if (form.pricingType === "per_km" && (destCoords || form.toLocation.trim())) {
                        handleCalculateDistance({ coordsOverride: coords, fromLabelOverride: item.label, silent: true });
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[var(--fg)]/5 font-mono text-xs text-[var(--fg)] truncate transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="hidden md:flex items-center justify-center pb-2.5 text-[var(--fg-muted)]">
            <div className="w-9 h-9 rounded-full border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center">
              <ArrowRight size={14} />
            </div>
          </div>

          <div className="relative">
            <FormField label="To (Destination)" error={errors.toLocation} required>
              <Input
                placeholder="e.g. Kesinga, Kalahandi"
                value={form.toLocation}
                onFocus={() => setActivePlaceField("to")}
                onBlur={() => setTimeout(() => setActivePlaceField((f) => (f === "to" ? null : f)), 180)}
                onChange={(e) => {
                  setDestCoords(null);
                  setRouteEstimate(null);
                  setDistanceHint("");
                  setActivePlaceField("to");
                  setForm((p) => ({ ...p, toLocation: e.target.value }));
                  setErrors((p) => ({ ...p, toLocation: undefined }));
                }}
                error={!!errors.toLocation}
              />
            </FormField>
            {activePlaceField === "to" && toSuggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl overflow-hidden">
                {toSuggestions.map((item, idx) => (
                  <button
                    key={`${item.lat}-${item.lon}-${idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const coords = { lat: item.lat, lon: item.lon };
                      setDestCoords(coords);
                      setForm((p) => ({ ...p, toLocation: item.label }));
                      setToSuggestions([]);
                      setActivePlaceField(null);
                      if (form.pricingType === "per_km" && (originCoords || form.fromLocation.trim())) {
                        handleCalculateDistance({ destCoordsOverride: coords, toLabelOverride: item.label, silent: true });
                      }
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[var(--fg)]/5 font-mono text-xs text-[var(--fg)] truncate transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Optional Fields Accordion (keeps primary form minimal + optional Season link) */}
      <div className="rounded-2xl border border-[var(--border)] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowOptional((v) => !v)}
          className="w-full px-3.5 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between bg-[var(--fg)]/[0.02] hover:bg-[var(--fg)]/[0.04] transition-colors text-left"
        >
          <div className="flex items-center gap-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-widest text-[var(--fg-muted)] min-w-0">
            <Clock size={12} className="shrink-0" />
            <span className="shrink-0">Optional Details</span>
            <span className="text-[10px] opacity-70 normal-case tracking-normal truncate">
              ({form.seasonId ? seasons.find((s) => String(s.id) === String(form.seasonId))?.name || "Season linked" : "Standalone"}
              {form.tripTime ? ` · ${form.tripTime}` : ""}
              {form.passengerCount ? ` · ${form.passengerCount} pax` : ""})
            </span>
          </div>
          <ChevronDown
            size={15}
            className={`shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${showOptional ? "rotate-180" : ""}`}
          />
        </button>

        {showOptional && (
          <div ref={optionalDrawerRef} className="p-3.5 sm:p-5 border-t border-[var(--border)] grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <FormField label="Season (Optional)">
              <select
                value={form.seasonId}
                onChange={(e) => setForm((p) => ({ ...p, seasonId: e.target.value }))}
                className="w-full px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[var(--fg)] text-xs sm:text-sm font-mono focus:outline-none focus:border-[var(--fg)]/30"
                style={{ minHeight: "44px" }}
              >
                <option value="">No Season (Monthly/Yearly)</option>
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="Trip Time">
              <Input
                type="time"
                value={form.tripTime}
                onChange={(e) => setForm((p) => ({ ...p, tripTime: e.target.value }))}
              />
            </FormField>

            <FormField
              label={
                selectedVehicle?.default_capacity
                  ? `Passengers (Cap: ${selectedVehicle.default_capacity})`
                  : "Passengers"
              }
              error={errors.passengerCount}
            >
              <Input
                type="number"
                min="1"
                step="1"
                placeholder="Optional"
                value={form.passengerCount}
                onChange={(e) => {
                  setForm((p) => ({ ...p, passengerCount: e.target.value }));
                  setErrors((p) => ({ ...p, passengerCount: undefined }));
                }}
                error={!!errors.passengerCount}
              />
            </FormField>

            <FormField label="Additional Notes">
              <Input
                placeholder="Luggage, wait time..."
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </FormField>
          </div>
        )}
      </div>

      {/* 5. Flexible Trip Pricing & Payment Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Pricing Panel */}
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-3.5 sm:p-5 flex flex-col gap-3.5 sm:gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
              <Calculator size={12} />
              <span>Pricing Mode</span>
            </div>
            <span className="font-mono text-[9px] sm:text-[10px] text-[var(--fg-muted)]">No fixed rates</span>
          </div>

          {/* Pricing Method Switcher (compact 3-col on mobile, full card on sm+) */}
          <div ref={pricingTabsRef} className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {PRICING_OPTIONS.map((opt) => {
              const active = form.pricingType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePricingTypeChange(opt.id)}
                  className={`relative rounded-xl px-2 py-2 sm:px-3 sm:py-2.5 text-center sm:text-left border transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--fg)] text-[var(--bg)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {active && (
                    <div
                      data-pricing-pill="active"
                      className="absolute inset-0 rounded-xl bg-[var(--fg)]"
                    />
                  )}
                  <div className="relative z-10">
                    <div className="font-mono text-[10px] sm:hidden font-medium leading-tight">{opt.shortLabel}</div>
                    <div className="hidden sm:block font-mono text-[11px] font-medium leading-tight">{opt.label}</div>
                    <div className={`hidden sm:block font-mono text-[9px] mt-0.5 ${active ? "opacity-75" : "opacity-60"}`}>
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Dynamic Pricing Inputs */}
          {form.pricingType === "per_km" && (
            <div className="flex flex-col gap-3">
              {/* Quick Auto-Distance Assist Bar */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 sm:p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[9px] sm:text-[10px] uppercase tracking-widest text-[var(--fg-muted)] flex items-center gap-1.5">
                    <Navigation size={11} />
                    <span className="sm:hidden">Distance</span>
                    <span className="hidden sm:inline">Quick Distance Assist</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCalculateDistance({ silent: false })}
                      disabled={calculatingDistance || locatingOrigin}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fg)] text-[var(--bg)] font-mono text-[10px] uppercase tracking-widest hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                      style={{ minHeight: "30px" }}
                    >
                      {calculatingDistance ? <RefreshCw size={11} className="animate-spin" /> : <Sparkles size={11} />}
                      <span className="sm:hidden">{calculatingDistance ? "…" : "Calc"}</span>
                      <span className="hidden sm:inline">{calculatingDistance ? "Calculating…" : "Auto Calc km"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUseCurrentLocation({ alsoCalculateDistance: true })}
                      disabled={locatingOrigin || calculatingDistance}
                      title="Use current GPS location as From and calculate distance to Destination"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--fg)]/[0.03] hover:bg-[var(--fg)]/[0.08] font-mono text-[10px] uppercase tracking-widest text-[var(--fg)] transition-colors disabled:opacity-50 cursor-pointer"
                      style={{ minHeight: "30px" }}
                    >
                      {locatingOrigin ? <RefreshCw size={11} className="animate-spin" /> : <LocateFixed size={11} />}
                      <span className="sm:hidden">GPS</span>
                      <span className="hidden sm:inline">From Here → To</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleRoundTrip}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-mono text-[10px] uppercase tracking-widest transition-colors cursor-pointer ${
                        isRoundTrip
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "border-[var(--border)] bg-[var(--fg)]/[0.03] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                      style={{ minHeight: "30px" }}
                    >
                      <Repeat size={11} />
                      <span>×2</span>
                      <span className="hidden sm:inline">Round Trip</span>
                    </button>
                  </div>
                </div>

                {routeEstimate && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] font-mono text-[10px] text-[var(--fg-muted)]">
                    <span>
                      {routeEstimate.source === "osrm_driving" ? "Road route:" : "Est. road distance:"}{" "}
                      <strong className="text-[var(--fg)]">{routeEstimate.distanceKm} km</strong>
                      {routeEstimate.durationMins ? ` · ~${routeEstimate.durationMins} min` : ""}
                      {routeEstimate.roundTrip ? " (2-way)" : " (1-way)"}
                    </span>
                    <span className="truncate max-w-full opacity-75">
                      {originCoords ? "GPS Origin" : form.fromLocation} → {form.toLocation}
                    </span>
                  </div>
                )}

                {distanceHint && (
                  <div className="pt-1.5 border-t border-[var(--border)] font-mono text-[10px] text-amber-600 dark:text-amber-400">
                    {distanceHint}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label={isRoundTrip ? "Distance (km · Round Trip)" : "Distance (km)"} error={errors.distanceKm} required>
                  <div ref={distanceInputRef}>
                    <Input
                      type="number"
                      min="0.1"
                      step="0.1"
                      placeholder="Auto or enter km"
                      value={form.distanceKm}
                      onChange={(e) => {
                        setFinalAmountOverridden(false);
                        setForm((p) => ({ ...p, distanceKm: e.target.value }));
                        setErrors((p) => ({ ...p, distanceKm: undefined }));
                      }}
                      error={!!errors.distanceKm}
                    />
                  </div>
                </FormField>

                <FormField label="Rate per km (₹)" error={errors.ratePerKm} required>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="e.g. 15"
                    value={form.ratePerKm}
                    onChange={(e) => {
                      setFinalAmountOverridden(false);
                      setForm((p) => ({ ...p, ratePerKm: e.target.value }));
                      setErrors((p) => ({ ...p, ratePerKm: undefined }));
                    }}
                    error={!!errors.ratePerKm}
                  />
                </FormField>
              </div>
            </div>
          )}

          {/* Price Breakdown & Editable Final Payable Amount */}
          <div className="flex flex-col gap-3 pt-1">
            {form.pricingType === "per_km" && calculatedPerKm > 0 && (
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--border)] font-mono text-xs">
                <span className="text-[var(--fg-muted)]">
                  Breakdown: {form.distanceKm} km × {fmt(form.ratePerKm)}/km
                </span>
                <span className="text-[var(--fg)] font-medium">{fmt(calculatedPerKm)}</span>
              </div>
            )}

            <FormField label="Final Payable Amount (₹) — Review / Edit" error={errors.finalAmount} required>
              <div className="relative">
                <Input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Enter final trip amount"
                  value={effectiveFinalAmount}
                  onChange={(e) => {
                    setFinalAmountOverridden(true);
                    setForm((p) => ({ ...p, finalAmount: e.target.value }));
                    setErrors((p) => ({ ...p, finalAmount: undefined }));
                  }}
                  error={!!errors.finalAmount}
                  className="text-base font-medium pr-28"
                />
                {form.pricingType === "per_km" && finalAmountOverridden && calculatedPerKm > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFinalAmountOverridden(false);
                      setForm((p) => ({ ...p, finalAmount: String(calculatedPerKm) }));
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md bg-[var(--fg)]/[0.06] hover:bg-[var(--fg)]/[0.12] font-mono text-[10px] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    style={{ minHeight: "26px", minWidth: "auto" }}
                  >
                    Use {fmt(calculatedPerKm)}
                  </button>
                )}
              </div>
            </FormField>
          </div>
        </div>

        {/* Straightforward Payment Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                <Wallet size={12} />
                <span>Payment Recording</span>
              </div>
              <span className={`px-2 py-0.5 rounded-md border font-mono text-[10px] uppercase tracking-wider ${statusBadgeStyle}`}>
                {derivedPaymentStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Amount Paid (₹)" error={errors.amountPaid}>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={form.amountPaid}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, amountPaid: e.target.value }));
                    setErrors((p) => ({ ...p, amountPaid: undefined }));
                  }}
                  error={!!errors.amountPaid}
                />
              </FormField>

              <FormField label="Method (Optional)">
                <select
                  value={form.paymentMethod}
                  onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                  className="w-full px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[var(--fg)] text-sm font-mono focus:outline-none focus:border-[var(--fg)]/30"
                  style={{ minHeight: "44px" }}
                >
                  <option value="">Select…</option>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </FormField>
            </div>

            {/* Quick payment shortcuts */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, amountPaid: effectiveFinalAmount || "0", paymentMethod: p.paymentMethod || "Cash" }))}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
                style={{ minHeight: "30px" }}
              >
                Mark Full Paid
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, amountPaid: "0" }))}
                className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
                style={{ minHeight: "30px" }}
              >
                Unpaid (₹0)
              </button>
            </div>
          </div>

          {/* Live Payment Summary Box */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 flex flex-col gap-1.5 font-mono text-xs">
            <div className="flex justify-between text-[var(--fg-muted)]">
              <span>Total Amount</span>
              <span className="text-[var(--fg)]">{fmt(numericFinal)}</span>
            </div>
            <div className="flex justify-between text-[var(--fg-muted)]">
              <span>Paid</span>
              <span className="text-emerald-500">{fmt(numericPaid)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-[var(--border)] font-medium text-sm">
              <span>Remaining Balance</span>
              <span className={remainingBalance > 0 ? "text-amber-500" : "text-emerald-500"}>
                {fmt(remainingBalance)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Primary & Secondary Actions */}
      <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2 border-t border-[var(--border)]">
        {editingTrip ? (
          <button
            type="submit"
            disabled={submitting}
            className="col-span-2 inline-flex items-center justify-center gap-2 px-6 rounded-xl bg-[var(--fg)] text-[var(--bg)] font-mono text-xs uppercase tracking-widest font-medium hover:opacity-90 active:scale-[0.99] transition-all disabled:opacity-40 cursor-pointer"
            style={{ minHeight: "48px" }}
          >
            <Save size={15} />
            {submitting ? "Updating Trip…" : "Save Trip Changes"}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={(e) => handleAction("save", e)}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 rounded-xl border border-[var(--border)] bg-[var(--fg)]/[0.03] hover:bg-[var(--fg)]/[0.08] text-[var(--fg)] font-mono text-[11px] sm:text-xs uppercase tracking-widest font-medium active:scale-[0.99] transition-all disabled:opacity-40 cursor-pointer"
              style={{ minHeight: "46px" }}
            >
              <Save size={14} />
              <span className="sm:hidden">{submitting ? "Saving…" : "Save"}</span>
              <span className="hidden sm:inline">{submitting ? "Saving…" : "Save Trip"}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={(e) => handleAction("bill", e)}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-7 rounded-xl bg-[var(--fg)] text-[var(--bg)] font-mono text-[11px] sm:text-xs uppercase tracking-widest font-medium shadow-md sm:shadow-lg hover:opacity-90 active:scale-[0.98] transition-all disabled:opacity-40 cursor-pointer"
              style={{ minHeight: "46px" }}
            >
              <Receipt size={14} />
              <span className="sm:hidden">{submitting ? "Billing…" : "Save & Bill"}</span>
              <span className="hidden sm:inline">{submitting ? "Generating Bill…" : "Generate Bill"}</span>
            </button>
          </>
        )}
      </div>
    </form>
  );
}
