"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Printer, Download, Share2, MessageCircle, X, CheckCircle2, RefreshCw, ShieldCheck
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import SuccessCelebrationModal from "./SuccessCelebrationModal";
import {
  playBillGenerationSequence,
  runCipherReveal,
} from "@/utils/vehicleMotion";

const fmt = (n) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const fmtDate = (d) => {
  if (!d) return "—";
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return String(d);
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
};

const COMPANY = {
  name: "Mahalaxmi SB Traders",
  tagline: "Agricultural Trading & Transport Services",
  address: "Kalahandi, Odisha",
  phone: "Contact: +91 9556644965",
};

const PRICING_LABELS = {
  fixed: "Fixed Trip Fare",
  per_km: "Per-Kilometer Fare",
  custom: "Custom / Negotiated Fare",
};

const emptySubscribe = () => () => {};

export default function TripInvoiceModal({
  isOpen,
  onClose,
  trip,
  payments = [],
  justGenerated = false,
}) {
  const toast = useToast();
  const billRef = useRef(null);
  const stageRef = useRef(null);

  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfSuccess, setPdfSuccess] = useState(false);
  const [showPdfCelebration, setShowPdfCelebration] = useState(false);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [cipherBillNo, setCipherBillNo] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [isOpen, onClose]);

  // Run GSAP cinematic invoice unfold + cipher lock-in strictly once per opened bill
  const tripId = trip?.id;
  const billNumber = trip?.bill_number;
  useEffect(() => {
    if (!isOpen || !tripId || !billNumber) return;
    const cancelCipher = runCipherReveal(billNumber, setCipherBillNo, {
      durationMs: justGenerated ? 520 : 280,
    });
    const cleanupSeq = stageRef.current ? playBillGenerationSequence(stageRef.current) : () => {};
    return () => {
      cancelCipher();
      cleanupSeq();
    };
  }, [isOpen, tripId, billNumber, justGenerated]);

  if (!mounted || !isOpen || !trip) return null;

  // Shared PDF builder used by Download PDF, WhatsApp Share, and Native Share
  const buildPdfDocument = async () => {
    if (!billRef.current) throw new Error("Invoice preview not ready");
    const html2canvas = (await import("html2canvas")).default;
    const jsPDF = (await import("jspdf")).default;

    const canvas = await html2canvas(billRef.current, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
      windowWidth: 1024,
      onclone: (clonedDoc) => {
        const clonedEl = clonedDoc.getElementById("trip-bill-print-area");
        if (clonedEl) {
          clonedEl.style.width = "800px";
          clonedEl.style.maxWidth = "none";
          clonedEl.style.margin = "0 auto";
          clonedEl.style.boxShadow = "none";
        }
      },
    });

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const imgWidth = 210;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, imgWidth, imgHeight);
    return pdf;
  };

  const handleDownloadPDF = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const pdf = await buildPdfDocument();
      pdf.save(`MSBT_Trip_Bill_${trip.bill_number}.pdf`);
      setPdfSuccess(true);
      setShowPdfCelebration(true);
      setTimeout(() => setPdfSuccess(false), 2400);
    } catch (err) {
      toast("PDF generation failed: " + err.message, "error");
    } finally {
      setPdfBusy(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const buildShareText = () => {
    const lines = [
      `*${COMPANY.name} (MSBT)*`,
      `Trip Invoice: *${trip.bill_number}*`,
      `Date: ${fmtDate(trip.trip_date)}${trip.trip_time ? ` (${trip.trip_time})` : ""}`,
      `Customer: ${trip.customer_name}`,
      `Vehicle: ${trip.vehicle_name}${trip.registration_no ? ` (${trip.registration_no})` : ""}`,
      `Driver: ${trip.driver_name}`,
      `Route: ${trip.from_location} → ${trip.to_location}`,
    ];
    if (trip.passenger_count) {
      lines.push(`Passengers: ${trip.passenger_count}`);
    }
    if (trip.pricing_type === "per_km" && trip.distance_km && trip.rate_per_km !== null) {
      lines.push(`Pricing: ${trip.distance_km} km × ${fmt(trip.rate_per_km)}/km`);
    }
    lines.push(
      `Total Amount: *${fmt(trip.final_amount)}*`,
      `Amount Paid: ${fmt(trip.amount_paid)}`,
      `Remaining Balance: *${fmt(trip.remaining_balance)}*`,
      `Payment Status: *${trip.payment_status}*${trip.payment_method ? ` (${trip.payment_method})` : ""}`
    );
    if (trip.notes) {
      lines.push(`Notes: ${trip.notes}`);
    }
    return lines.join("\n");
  };

  const handleWhatsAppShare = async () => {
    if (sharingBusy) return;
    setSharingBusy(true);
    try {
      // Download the PDF locally first so the user can immediately attach it in WhatsApp
      const pdf = await buildPdfDocument();
      pdf.save(`MSBT_Trip_Bill_${trip.bill_number}.pdf`);

      const msg = encodeURIComponent(buildShareText());
      window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener,noreferrer");
      toast("PDF downloaded — attach it in the WhatsApp chat", "success");
    } catch (err) {
      const msg = encodeURIComponent(buildShareText());
      window.open(`https://wa.me/?text=${msg}`, "_blank", "noopener,noreferrer");
      toast("Opened WhatsApp message (PDF download skipped: " + err.message + ")", "warning");
    } finally {
      setSharingBusy(false);
    }
  };

  const handleNativeShare = async () => {
    if (sharingBusy) return;
    if (typeof navigator === "undefined" || !navigator.share) {
      try {
        await navigator.clipboard.writeText(buildShareText());
        toast("Native sharing not supported here — bill summary copied to clipboard", "warning");
      } catch {
        toast("Native device sharing is not supported on this browser", "warning");
      }
      return;
    }

    setSharingBusy(true);
    try {
      const pdf = await buildPdfDocument();
      const pdfBlob = pdf.output("blob");
      const file = new File([pdfBlob], `MSBT_Trip_Bill_${trip.bill_number}.pdf`, {
        type: "application/pdf",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `MSBT Trip Bill — ${trip.bill_number}`,
          text: `Trip invoice for ${trip.customer_name} (${trip.from_location} → ${trip.to_location})`,
          files: [file],
        });
      } else {
        await navigator.share({
          title: `MSBT Trip Bill — ${trip.bill_number}`,
          text: buildShareText(),
        });
      }
      toast("Bill shared successfully", "success");
    } catch (err) {
      if (err?.name !== "AbortError") {
        toast("Could not share bill: " + err.message, "error");
      }
    } finally {
      setSharingBusy(false);
    }
  };

  const statusColor =
    trip.payment_status === "Paid"
      ? "border-[#15803d] text-[#15803d] bg-[#f0fdf4]"
      : trip.payment_status === "Partial"
      ? "border-[#b45309] text-[#b45309] bg-[#fffbeb]"
      : "border-[#b91c1c] text-[#b91c1c] bg-[#fef2f2]";

  return createPortal(
    <>
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          #trip-bill-print-area, #trip-bill-print-area * { visibility: visible !important; }
          #trip-bill-print-area {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            background: white !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
        }
      `}</style>

      <div className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-6 overflow-y-auto">
        <div
          ref={stageRef}
          className="relative w-full max-w-4xl my-auto rounded-3xl bg-[var(--bg)] border border-[var(--border)] shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]"
        >
          {/* Controlled Matrix-inspired telemetry header bar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-[var(--border)] bg-white dark:bg-[#0c0c0e]">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                <CheckCircle2 size={16} />
              </div>
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{justGenerated ? "Bill Generated & Verified" : "Invoice Preview"}</span>
                  <span className="opacity-40">·</span>
                  <span className="text-[var(--fg)]">{cipherBillNo || trip.bill_number}</span>
                </div>
                <h3 className="font-display text-lg sm:text-xl text-[var(--fg)] leading-tight">
                  Trip Invoice Document
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice"
              className="w-9 h-9 rounded-full bg-[var(--fg)]/5 hover:bg-[var(--fg)]/10 flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Action Toolbar */}
          <div className="no-print flex flex-wrap items-center gap-2.5 px-4 sm:px-6 py-3 border-b border-[var(--border)] bg-[var(--fg)]/[0.02]">
            <button
              type="button"
              data-bill-action
              onClick={handleDownloadPDF}
              disabled={pdfBusy}
              className={`inline-flex items-center justify-center gap-2 px-4 rounded-xl font-mono text-xs uppercase tracking-widest font-medium transition-all disabled:opacity-50 cursor-pointer ${
                pdfSuccess
                  ? "bg-emerald-500 text-white shadow-md shadow-emerald-500/20 scale-[1.02]"
                  : "bg-[var(--fg)] text-[var(--bg)] hover:opacity-90"
              }`}
              style={{ minHeight: "40px" }}
            >
              {pdfBusy ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : pdfSuccess ? (
                <CheckCircle2 size={14} />
              ) : (
                <Download size={14} />
              )}
              {pdfBusy ? "Building PDF…" : pdfSuccess ? "PDF Saved ✓" : "Download PDF"}
            </button>

            <button
              type="button"
              data-bill-action
              onClick={handlePrint}
              className="inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-xs uppercase tracking-widest text-[var(--fg)] transition-all cursor-pointer"
              style={{ minHeight: "40px" }}
            >
              <Printer size={14} /> Print
            </button>

            <button
              type="button"
              data-bill-action
              onClick={handleWhatsAppShare}
              disabled={sharingBusy}
              className="inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 font-mono text-xs uppercase tracking-widest text-emerald-600 dark:text-emerald-400 transition-all disabled:opacity-50 cursor-pointer"
              style={{ minHeight: "40px" }}
            >
              <MessageCircle size={14} /> WhatsApp
            </button>

            <button
              type="button"
              data-bill-action
              onClick={handleNativeShare}
              disabled={sharingBusy}
              className="inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--fg)]/5 font-mono text-xs uppercase tracking-widest text-[var(--fg)] transition-all disabled:opacity-50 cursor-pointer"
              style={{ minHeight: "40px" }}
            >
              <Share2 size={14} /> Share
            </button>
          </div>

          {/* Scrollable Invoice Document Area */}
          <div data-lenis-prevent="true" className="relative flex-1 overflow-y-auto p-3 sm:p-6 md:p-8 bg-[var(--fg)]/[0.03]">
            {/* Controlled scanline sweep */}
            <div
              data-bill-scanline
              className="no-print pointer-events-none absolute inset-x-6 top-0 h-10 bg-gradient-to-b from-transparent via-emerald-500/10 to-transparent opacity-0 z-20"
            />

            <div
              id="trip-bill-print-area"
              ref={billRef}
              data-bill-sheet
              className="relative bg-[#ffffff] text-[#111827] rounded-2xl shadow-xl p-5 sm:p-8 md:p-10 max-w-3xl mx-auto border border-[#e5e7eb]"
              style={{ fontFamily: "'DM Mono', monospace" }}
            >
              {/* Devotional Header */}
              <div className="text-center mb-5 border-b border-dashed border-[#e5e7eb] pb-2 text-[#dc2626] font-bold tracking-widest text-[10px] sm:text-xs flex items-center justify-center gap-2 select-none">
                <span className="text-[#ea580c]">✿</span>
                <span>॥ जय श्री श्याम ॥</span>
                <span className="text-[#ea580c]">✿</span>
              </div>

              {/* Brand & Invoice Metadata Header */}
              <div data-bill-row className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b-2 border-[#000000] pb-6 mb-6">
                <div>
                  <div className="text-3xl sm:text-4xl font-bold tracking-tighter text-[#000000]">MSBT</div>
                  <div className="text-xs sm:text-sm font-bold text-[#111827] mt-0.5">{COMPANY.name}</div>
                  <div className="text-[10px] sm:text-xs text-[#6b7280] mt-1">{COMPANY.tagline}</div>
                  <div className="text-[10px] sm:text-xs text-[#6b7280]">{COMPANY.address}</div>
                  <div className="text-[10px] sm:text-xs text-[#6b7280]">{COMPANY.phone}</div>
                </div>

                <div className="sm:text-right flex flex-col sm:items-end">
                  <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-1">Trip Invoice</div>
                  <div className="text-sm sm:text-base font-bold text-[#000000] tracking-tight">{trip.bill_number}</div>
                  <div className="text-[10px] sm:text-xs text-[#4b5563] mt-2">
                    Booking Date: {fmtDate(trip.trip_date)}
                  </div>
                  {trip.trip_time && (
                    <div className="text-[10px] sm:text-xs text-[#6b7280]">
                      Time: {trip.trip_time}
                    </div>
                  )}
                  <div
                    data-bill-stamp
                    className={`mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-[10px] font-bold uppercase tracking-widest ${statusColor}`}
                  >
                    <ShieldCheck size={12} />
                    {trip.payment_status}
                  </div>
                </div>
              </div>

              {/* Customer & Vehicle Dispatch Details */}
              <div data-bill-row className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6 pb-6 border-b border-[#e5e7eb]">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-1.5">Billed To</div>
                  <div className="text-lg font-bold text-[#000000]">{trip.customer_name}</div>
                  {trip.passenger_count !== null && trip.passenger_count !== undefined && (
                    <div className="text-xs text-[#4b5563] mt-1">
                      Passengers: {trip.passenger_count}
                    </div>
                  )}
                </div>

                <div className="sm:text-right">
                  <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-1.5">Vehicle & Driver</div>
                  <div className="text-sm font-bold text-[#000000]">
                    {trip.vehicle_name} <span className="font-normal text-[#6b7280]">({trip.vehicle_type})</span>
                  </div>
                  {trip.registration_no && (
                    <div className="text-xs text-[#4b5563]">Reg: {trip.registration_no}</div>
                  )}
                  <div className="text-xs text-[#4b5563] mt-0.5">Driver: {trip.driver_name}</div>
                </div>
              </div>

              {/* Journey Strip */}
              <div data-bill-row className="mb-6 rounded-xl bg-[#f9fafb] border border-[#e5e7eb] p-4">
                <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-1.5">Journey Details</div>
                <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold text-[#111827]">
                  <span>{trip.from_location}</span>
                  <span className="text-[#6b7280]">→</span>
                  <span>{trip.to_location}</span>
                </div>
              </div>

              {/* Pricing Details Table */}
              <div data-bill-row className="mb-6">
                <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-2.5">Trip Charges & Breakdown</div>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#d1d5db] text-[#6b7280]">
                      <th className="text-left py-2 uppercase tracking-wider text-[10px]">Description</th>
                      <th className="text-left py-2 uppercase tracking-wider text-[10px]">Pricing Mode</th>
                      <th className="text-right py-2 uppercase tracking-wider text-[10px]">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-[#f3f4f6]">
                      <td className="py-3 pr-3">
                        <div className="font-bold text-[#111827]">
                          {trip.vehicle_name} Trip ({trip.from_location} → {trip.to_location})
                        </div>
                        {trip.pricing_type === "per_km" && trip.distance_km && (
                          <div className="text-[11px] text-[#4b5563] mt-0.5">
                            {trip.distance_km} km × {fmt(trip.rate_per_km)}/km = {fmt(trip.calculated_amount)}
                            {Number(trip.calculated_amount) !== Number(trip.final_amount) && (
                              <span> · Adjusted to {fmt(trip.final_amount)}</span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-[#4b5563]">
                        {PRICING_LABELS[trip.pricing_type] || trip.pricing_type}
                      </td>
                      <td className="py-3 text-right font-bold text-[#000000]">
                        {fmt(trip.final_amount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Additional Notes (only when available) */}
              {trip.notes && (
                <div data-bill-row className="mb-6 rounded-xl border border-dashed border-[#d1d5db] p-3.5 bg-[#fafafa]">
                  <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-1">Additional Notes</div>
                  <div className="text-xs text-[#374151] leading-relaxed">{trip.notes}</div>
                </div>
              )}

              {/* Payment History if recorded */}
              {payments.length > 0 && (
                <div data-bill-row className="mb-6">
                  <div className="text-[10px] uppercase tracking-widest text-[#9ca3af] mb-2">Payments Recorded</div>
                  <div className="border border-[#e5e7eb] rounded-lg overflow-hidden">
                    <table className="w-full text-[11px]">
                      <tbody>
                        {payments.map((p, idx) => (
                          <tr key={p.id} className={idx % 2 === 0 ? "bg-[#f9fafb]" : "bg-white"}>
                            <td className="px-3 py-2 text-[#4b5563]">{fmtDate(p.payment_date)}</td>
                            <td className="px-3 py-2 text-[#111827]">{p.payment_method || "Cash"}</td>
                            <td className="px-3 py-2 text-right font-bold text-[#15803d]">{fmt(p.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Final Totals */}
              <div data-bill-row className="border-t-2 border-[#000000] pt-5 flex justify-end">
                <div className="w-full sm:w-72">
                  <div className="flex justify-between py-1 text-xs text-[#4b5563]">
                    <span>Final Payable Amount</span>
                    <span className="font-bold text-[#111827]">{fmt(trip.final_amount)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-xs text-[#4b5563]">
                    <span>
                      Amount Paid{trip.payment_method ? ` (${trip.payment_method})` : ""}
                    </span>
                    <span className="font-bold text-[#15803d]">{fmt(trip.amount_paid)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-t border-[#000000] mt-2 text-sm font-bold">
                    <span>Remaining Balance</span>
                    <span className={Number(trip.remaining_balance) > 0 ? "text-[#b91c1c]" : "text-[#15803d]"}>
                      {fmt(trip.remaining_balance)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Signature Block */}
              <div data-bill-row className="mt-10 sm:mt-14 pt-6 border-t border-[#e5e7eb] flex flex-row justify-between items-end">
                <div>
                  <div className="w-24 sm:w-32 border-b border-[#9ca3af] mb-1" />
                  <div className="text-[10px] text-[#9ca3af] uppercase tracking-widest">Customer Signature</div>
                </div>
                <div className="text-right flex flex-col items-end gap-1">
                  <div className="h-12 w-24 sm:w-32 relative my-1 flex justify-end">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/signature.png" alt="Authorised Signature" className="h-full object-contain" />
                  </div>
                  <div className="text-[10px] text-[#9ca3af] uppercase tracking-widest">Authorised Signature</div>
                </div>
              </div>

              {/* Footer */}
              <div className="mt-8 text-center text-[10px] text-[#9ca3af] uppercase tracking-widest">
                MSBT Digital ERP · Vehicle & Trip Billing · {trip.bill_number}
              </div>
            </div>
          </div>
        </div>
      </div>

      <SuccessCelebrationModal
        isOpen={showPdfCelebration}
        onClose={() => setShowPdfCelebration(false)}
        title="PDF Downloaded!"
        headline={fmt(trip.final_amount)}
        badgeText={trip.bill_number}
        subtitle="Invoice PDF saved — ready to print or share on WhatsApp"
        trip={trip}
        autoCloseMs={2600}
      />
    </>,
    document.body
  );
}
