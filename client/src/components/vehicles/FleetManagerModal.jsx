"use client";

import React, { useState } from "react";
import { Plus, Edit2, Check } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { FormField, Input } from "@/components/ui/index";
import VehicleIllustration from "./VehicleIllustration";

const VISUAL_KEYS = [
  { id: "sedan", label: "Sedan" },
  { id: "hatchback", label: "Hatchback" },
  { id: "auto", label: "Auto" },
  { id: "suv", label: "SUV" },
  { id: "van", label: "Van" },
];

export default function FleetManagerModal({
  isOpen,
  onClose,
  vehicles = [],
  staff = [],
  onCreateVehicle,
  onUpdateVehicle,
}) {
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    vehicleType: "Car",
    registrationNo: "",
    defaultCapacity: "",
    defaultDriver: "Damru",
    defaultDriverUserId: "",
    visualKey: "sedan",
    status: "active",
    notes: "",
  });

  const resetForm = () => {
    setEditingId(null);
    setForm({
      name: "",
      vehicleType: "Car",
      registrationNo: "",
      defaultCapacity: "",
      defaultDriver: "Damru",
      defaultDriverUserId: "",
      visualKey: "sedan",
      status: "active",
      notes: "",
    });
  };

  const startEdit = (v) => {
    setEditingId(v.id);
    setForm({
      name: v.name || "",
      vehicleType: v.vehicle_type || "Car",
      registrationNo: v.registration_no || "",
      defaultCapacity: v.default_capacity !== null && v.default_capacity !== undefined ? String(v.default_capacity) : "",
      defaultDriver: v.default_driver || "Damru",
      defaultDriverUserId: v.default_driver_user_id || "",
      visualKey: v.visual_key || "sedan",
      status: v.status || "active",
      notes: v.notes || "",
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || busy) return;
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        vehicleType: form.vehicleType.trim() || "Car",
        registrationNo: form.registrationNo.trim(),
        defaultCapacity: form.defaultCapacity !== "" ? parseInt(form.defaultCapacity, 10) : null,
        defaultDriver: form.defaultDriver.trim() || "Damru",
        defaultDriverUserId: form.defaultDriverUserId || null,
        visualKey: form.visualKey,
        status: form.status,
        notes: form.notes.trim(),
      };
      if (editingId) {
        await onUpdateVehicle(editingId, payload);
      } else {
        await onCreateVehicle(payload);
      }
      resetForm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Manage Organization Fleet" maxWidth="max-w-3xl">
      <div className="flex flex-col gap-6 font-mono text-xs">
        {/* Existing Fleet */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {vehicles.map((v) => (
            <div
              key={v.id}
              className={`rounded-2xl border p-3.5 flex flex-col gap-2 ${
                v.status === "inactive" ? "opacity-55 border-[var(--border)]" : "border-[var(--border)] bg-[var(--fg)]/[0.02]"
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)]">{v.vehicle_type}</span>
                  <h4 className="font-display text-base text-[var(--fg)]">{v.name}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(v)}
                  className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--fg)]/5 flex items-center justify-center"
                  style={{ minHeight: "32px", minWidth: "32px" }}
                >
                  <Edit2 size={12} />
                </button>
              </div>
              <VehicleIllustration visualKey={v.visual_key} vehicleName={v.name} className="w-28 h-16" />
              <div className="text-[10px] text-[var(--fg-muted)] flex justify-between">
                <span>Driver: {v.default_driver}</span>
                <span>{v.default_capacity ? `Cap: ${v.default_capacity}` : "Flexible"}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Add / Edit Vehicle Form */}
        <form onSubmit={handleSubmit} className="rounded-2xl border border-[var(--border)] bg-[var(--fg)]/[0.02] p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg text-[var(--fg)]">
              {editingId ? `Edit ${form.name || "Vehicle"}` : "Add New Vehicle to Fleet"}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-[10px] uppercase tracking-widest text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                + New Vehicle
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Vehicle Name" required>
              <Input
                placeholder="e.g. Bolero"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </FormField>
            <FormField label="Type">
              <Input
                placeholder="Car / Auto / Van"
                value={form.vehicleType}
                onChange={(e) => setForm((p) => ({ ...p, vehicleType: e.target.value }))}
              />
            </FormField>
            <FormField label="Registration #">
              <Input
                placeholder="Optional plate no."
                value={form.registrationNo}
                onChange={(e) => setForm((p) => ({ ...p, registrationNo: e.target.value }))}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField label="Default Driver (Staff or Custom)">
              <div className="flex flex-col gap-1.5">
                {staff.length > 0 && (
                  <select
                    value={form.defaultDriverUserId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const member = staff.find((u) => String(u.id) === String(uid));
                      setForm((p) => ({
                        ...p,
                        defaultDriverUserId: uid,
                        defaultDriver: member ? (member.full_name || member.username) : p.defaultDriver,
                      }));
                    }}
                    className="w-full px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-xs font-mono"
                    style={{ minHeight: "38px" }}
                  >
                    <option value="">Custom driver name…</option>
                    {staff.filter((u) => u.status === "active").map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name || u.username} ({u.role})
                      </option>
                    ))}
                  </select>
                )}
                <Input
                  placeholder="Damru"
                  value={form.defaultDriver}
                  onChange={(e) => setForm((p) => ({ ...p, defaultDriver: e.target.value, defaultDriverUserId: "" }))}
                />
              </div>
            </FormField>
            <FormField label="Capacity (Optional)">
              <Input
                type="number"
                min="1"
                step="1"
                placeholder="Blank = configurable"
                value={form.defaultCapacity}
                onChange={(e) => setForm((p) => ({ ...p, defaultCapacity: e.target.value }))}
              />
            </FormField>
            <FormField label="Status">
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="w-full px-3 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-sm font-mono"
                style={{ minHeight: "44px" }}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </FormField>
          </div>

          <FormField label="Vehicle Visual">
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {VISUAL_KEYS.map((vk) => (
                <button
                  key={vk.id}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, visualKey: vk.id }))}
                  className={`rounded-xl border p-2 flex flex-col items-center gap-1 transition-all ${
                    form.visualKey === vk.id
                      ? "border-[var(--fg)] bg-[var(--fg)]/10"
                      : "border-[var(--border)] bg-[var(--bg)]"
                  }`}
                >
                  <VehicleIllustration visualKey={vk.id} active={form.visualKey === vk.id} className="w-16 h-10" />
                  <span className="text-[9px] uppercase tracking-widest">{vk.label}</span>
                </button>
              ))}
            </div>
          </FormField>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={busy || !form.name.trim()}
              className="inline-flex items-center gap-2 px-5 rounded-xl bg-[var(--fg)] text-[var(--bg)] text-xs uppercase tracking-widest font-medium disabled:opacity-40"
              style={{ minHeight: "44px" }}
            >
              {editingId ? <Check size={14} /> : <Plus size={14} />}
              {busy ? "Saving…" : editingId ? "Update Vehicle" : "Add Vehicle"}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
