"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Eye, EyeOff, AlertCircle } from "lucide-react";

const PREMIUM_EASE = [0.22, 1, 0.36, 1];

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({ username: "", password: "", remember: true });
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Redirect if already logged in
  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username || !form.password) {
      setError("Please enter your username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await login(form.username, form.password, form.remember);
      router.replace("/");
    } catch (err) {
      setError(err.message || "Login failed. Check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const set = (f) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm(p => ({ ...p, [f]: v }));
    if (error) setError("");
  };

  const letters = ["M", "S", "B", "T"];

  return (
    <div
      className="fixed inset-0 bg-[#fafafa] flex items-center justify-center overflow-hidden font-sans selection:bg-black/10 selection:text-black"
      style={{ 
        padding: 'max(1rem, env(safe-area-inset-top, 1rem)) 1rem max(1rem, env(safe-area-inset-bottom, 1rem)) 1rem',
      }}
    >
      {/* Soft Ambient Background Elements */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] bg-zinc-200/50 rounded-full filter blur-[100px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-zinc-300/40 rounded-full filter blur-[120px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: PREMIUM_EASE }}
        className="relative z-10 w-full max-w-md"
      >
        {/* Soft Glassmorphic Card */}
        <div className="bg-white/40 backdrop-blur-2xl border border-white/60 shadow-[0_8px_32px_0_rgba(0,0,0,0.05)] rounded-3xl overflow-hidden">
          
          {/* Header */}
          <div className="px-6 sm:px-10 pt-10 pb-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.6 }}
              className="flex flex-col items-center justify-center"
            >
              <div className="flex items-end gap-0.5 mb-2">
                {letters.map((l, i) => (
                  <motion.span
                    key={l}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 + i * 0.1, duration: 0.5 }}
                    className="font-bold text-4xl sm:text-5xl tracking-tight text-zinc-900"
                  >
                    {l}
                  </motion.span>
                ))}
              </div>
              <p className="font-medium text-xs text-zinc-500 uppercase tracking-widest mt-2">Welcome Back</p>
            </motion.div>
          </div>

          <div className="px-6 sm:px-10 pb-10">
            {/* Form */}
            <motion.form
              onSubmit={handleSubmit}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5, duration: 0.5 }}
              className="flex flex-col gap-5"
            >
              {/* Username */}
              <div className="flex flex-col gap-1.5">
                <label className="font-medium text-[11px] uppercase tracking-wider text-zinc-500 ml-1">
                  Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  autoFocus
                  placeholder="admin"
                  value={form.username}
                  onChange={set("username")}
                  className="w-full h-12 px-4 bg-white/50 border border-white/60 text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:bg-white/80 focus:border-white focus:ring-4 focus:ring-black/5 transition-all rounded-2xl shadow-sm"
                />
              </div>

              {/* Password */}
              <div className="flex flex-col gap-1.5">
                <label className="font-medium text-[11px] uppercase tracking-wider text-zinc-500 ml-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={form.password}
                    onChange={set("password")}
                    className="w-full h-12 px-4 pr-12 bg-white/50 border border-white/60 text-zinc-900 placeholder-zinc-400 text-sm font-medium focus:outline-none focus:bg-white/80 focus:border-white focus:ring-4 focus:ring-black/5 transition-all rounded-2xl shadow-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 transition-colors"
                  >
                    {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Remember me */}
              <label className="flex items-center gap-3 cursor-pointer group mt-1 ml-1">
                <div className="relative flex items-center justify-center">
                  <input
                    type="checkbox"
                    checked={form.remember}
                    onChange={set("remember")}
                    className="sr-only"
                  />
                  <div className={`w-5 h-5 rounded-lg border transition-all flex items-center justify-center ${form.remember ? 'bg-zinc-900 border-zinc-900' : 'bg-white/50 border-white/60 group-hover:bg-white'}`}>
                    {form.remember && (
                      <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 16 16">
                        <path stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d="M3 8l4 4 6-6" />
                      </svg>
                    )}
                  </div>
                </div>
                <span className="font-medium text-[11px] text-zinc-500 uppercase tracking-wider">
                  Keep me signed in
                </span>
              </label>

              {/* Error */}
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -5, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, scale: 0.95, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="flex items-center gap-2 px-4 py-3 mt-1 bg-red-50/80 backdrop-blur-md border border-red-100 text-red-600 font-medium rounded-2xl shadow-sm">
                      <AlertCircle size={16} className="shrink-0" />
                      <span className="text-xs">{error}</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Submit */}
              <motion.button
                type="submit"
                disabled={loading}
                whileHover={!loading ? { scale: 1.01 } : {}}
                whileTap={!loading ? { scale: 0.99 } : {}}
                className="w-full h-12 mt-2 bg-zinc-900 text-white font-medium text-sm rounded-2xl disabled:opacity-50 transition-all shadow-md hover:shadow-lg hover:bg-black flex items-center justify-center"
              >
                {loading ? (
                  <span className="inline-flex items-center gap-2 justify-center">
                    <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    Signing in...
                  </span>
                ) : "Sign In"}
              </motion.button>
            </motion.form>
          </div>
          
          {/* Footer inside card */}
          <div className="px-6 py-4 bg-white/20 border-t border-white/30 text-center">
            <p className="font-medium text-[10px] text-zinc-400 uppercase tracking-widest">
              MSBT SYS. © 2026
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
