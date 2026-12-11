"use client";

import { useEffect, useState } from "react";

// One toast for the whole admin area. A save calls showToast() just before the page refreshes or moves;
// the message is also kept in sessionStorage so it still shows if the page is replaced on the way.
const storageKey = "mls-toast";
const eventName = "mls-toast";
type Toast = { id: number; message: string };

export function showToast(message: string) {
  const toast: Toast = { id: Date.now(), message };
  try { sessionStorage.setItem(storageKey, JSON.stringify(toast)); } catch {}
  window.dispatchEvent(new CustomEvent<Toast>(eventName, { detail: toast }));
}

function takeStored(): Toast | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    const toast = raw ? JSON.parse(raw) as Toast : null;
    // Ignore a message left behind long ago, e.g. by a tab that was closed mid-save.
    return toast && Date.now() - toast.id < 10_000 ? toast : null;
  } catch { return null; }
}

export function Toaster() {
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    const stored = takeStored();
    if (stored) queueMicrotask(() => setToast(stored));
    const listen = (event: Event) => { takeStored(); setToast((event as CustomEvent<Toast>).detail); };
    window.addEventListener(eventName, listen);
    return () => window.removeEventListener(eventName, listen);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  return <div className="admin-toast-region" role="status" aria-live="polite">
    {toast && <button key={toast.id} type="button" className="admin-toast" onClick={() => setToast(null)} title="ปิด">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      <span>{toast.message}</span>
    </button>}
  </div>;
}
