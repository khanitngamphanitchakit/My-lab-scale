"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type ToggleEvent } from "react";

// The "⋮" menu on a table row (jobs, staff). A native popover sits in the top layer, so a table's scroll box never clips it,
// and it closes on Escape or a click elsewhere without extra code. `children` holds the Delete item (a form of its own).
export function RowMenu({ label, editHref, children }: { label: string; editHref?: string; children?: ReactNode }) {
  const id = `row-menu-${useId().replace(/:/g, "")}`;
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];

  // Opens under the button; flips above when there is no room below.
  function place() {
    const anchor = button.current?.getBoundingClientRect(), panel = menu.current;
    if (!anchor || !panel) return;
    const below = anchor.bottom + 6, above = anchor.top - panel.offsetHeight - 6;
    panel.style.top = `${below + panel.offsetHeight > innerHeight - 8 && above > 8 ? above : below}px`;
    // A button on the left half (phone cards) opens rightward from its left edge; otherwise the menu ends at the button's right edge.
    const left = anchor.left < innerWidth / 2 ? anchor.left : anchor.right - panel.offsetWidth;
    panel.style.left = `${Math.max(8, Math.min(left, innerWidth - panel.offsetWidth - 8))}px`;
  }

  function toggled(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== "open") return;
    place();
    items()[0]?.focus();
  }

  // While open the menu follows its button on scroll and resize; it closes once the button leaves the screen.
  useEffect(() => {
    const follow = () => {
      if (!menu.current?.matches(":popover-open")) return;
      const anchor = button.current?.getBoundingClientRect();
      if (!anchor || anchor.bottom < 0 || anchor.top > innerHeight) menu.current.hidePopover(); else place();
    };
    addEventListener("scroll", follow, true);
    addEventListener("resize", follow);
    return () => { removeEventListener("scroll", follow, true); removeEventListener("resize", follow); };
  }, []);

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const list = items(), at = list.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? at + 1 : event.key === "ArrowUp" ? at - 1 : event.key === "Home" ? 0 : event.key === "End" ? list.length - 1 : null;
    if (next === null || !list.length) return;
    event.preventDefault();
    list[(next + list.length) % list.length].focus();
  }

  return <>
    <button ref={button} type="button" className="ghost-button row-menu-button" popoverTarget={id}
      aria-haspopup="menu" aria-label={label} title="ตัวเลือก">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="5" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="12" cy="19" r="1.9" />
      </svg>
    </button>
    <div ref={menu} id={id} popover="auto" role="menu" aria-label={label} className="row-menu" onToggle={toggled} onKeyDown={keys}>
      {editHref && <Link role="menuitem" className="row-menu-item" href={editHref} onClick={() => menu.current?.hidePopover()}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="m15 5 4 4M3 21l4.8-1.1L21 6.7a1.6 1.6 0 0 0 0-2.3l-1.4-1.4a1.6 1.6 0 0 0-2.3 0L4.1 16.2Z" />
        </svg>Edit</Link>}
      {children}
    </div>
  </>;
}

/** The red Delete item: asks first, then submits its own form; answering also closes the menu. */
export function DeleteMenuItem({ question, disabled }: { question: string; disabled?: boolean }) {
  return <button type="submit" role="menuitem" className="row-menu-item is-danger" name="intent" value="delete" formNoValidate disabled={disabled}
    onClick={event => {
      if (!window.confirm(question)) event.preventDefault();
      event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
    }}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7" />
    </svg>Delete
  </button>;
}
