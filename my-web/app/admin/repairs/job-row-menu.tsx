"use client";

import Link from "next/link";
import { useEffect, useRef, type KeyboardEvent, type ToggleEvent } from "react";
import { DeleteJobForm } from "./intake-editor";
import { jobNumber } from "./model";
import type { RepairJob } from "./store";

// The "⋮" menu on a job row. A native popover sits in the top layer, so the table's scroll box never clips it,
// and it closes on Escape or a click elsewhere without extra code.
export function JobRowMenu({ job, editHref, editable, deletable }: { job: RepairJob; editHref: string; editable: boolean; deletable: boolean }) {
  const id = `job-menu-${job.id}`;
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
    <button ref={button} type="button" className="ghost-button queue-icon-button job-menu-button" popoverTarget={id}
      aria-haspopup="menu" aria-label={`ตัวเลือกใบงาน ${jobNumber(job.id)}`} title="ตัวเลือก">
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="12" cy="5" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="12" cy="19" r="1.9" />
      </svg>
    </button>
    <div ref={menu} id={id} popover="auto" role="menu" aria-label={`ตัวเลือกใบงาน ${jobNumber(job.id)}`} className="job-menu"
      onToggle={toggled} onKeyDown={keys}>
      {editable && <Link role="menuitem" className="job-menu-item" href={editHref} onClick={() => menu.current?.hidePopover()}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="m15 5 4 4M3 21l4.8-1.1L21 6.7a1.6 1.6 0 0 0 0-2.3l-1.4-1.4a1.6 1.6 0 0 0-2.3 0L4.1 16.2Z" />
        </svg>Edit</Link>}
      {deletable && <DeleteJobForm job={job} menuItem />}
    </div>
  </>;
}
