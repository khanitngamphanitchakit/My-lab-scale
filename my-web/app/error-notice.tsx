"use client";

import { useEffect, useTransition, type ReactNode } from "react";
import "./notice.css";

/** The card shown when a page fails to load. The reference matches the same error in the server log; the error text itself is never shown. */
export function ErrorNotice({ error, retry, title, home, homeLabel, children }: {
  error: unknown; retry: () => void; title: string; home: string; homeLabel: string; children: ReactNode;
}) {
  const [trying, startTrying] = useTransition();
  useEffect(() => { console.error(error); }, [error]);
  const reference = error instanceof Error && "digest" in error ? String(error.digest) : "";
  return <main className="notice">
    <div className="notice-card" role="alert">
      <h1>{title}</h1>
      {children}
      <div className="notice-actions">
        <button type="button" className="button" disabled={trying} onClick={() => startTrying(() => retry())}>{trying ? "กำลังลองใหม่…" : "ลองใหม่"}</button>
        {/* A plain link: a full page load also clears whatever state broke the page. */}
        <a className="notice-link" href={home}>{homeLabel}</a>
      </div>
      {reference && <p className="notice-reference">รหัสอ้างอิง {reference}</p>}
    </div>
  </main>;
}
