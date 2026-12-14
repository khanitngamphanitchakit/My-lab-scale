"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";

// On phones the side menu folds behind one button; on wider screens the wrapper is display: contents and the button is hidden.
export function ShellMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  // Following a link closes the menu so the chosen page is visible.
  const closeOnLink = (event: MouseEvent<HTMLDivElement>) => { if ((event.target as HTMLElement).closest("a")) setOpen(false); };
  return <>
    <button type="button" className="shell-menu-button" aria-expanded={open} aria-controls="shell-menu" onClick={() => setOpen(!open)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
      </svg>
      {open ? "ปิดเมนู" : "เมนู"}
    </button>
    <div id="shell-menu" className="shell-menu" data-open={open} onClick={closeOnLink}>{children}</div>
  </>;
}
