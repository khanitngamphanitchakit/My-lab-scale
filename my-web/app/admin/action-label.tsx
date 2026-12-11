import type { ReactNode } from "react";

export function ActionLabel({ busy, pendingText = "กำลังบันทึก…", children }: {
  busy: boolean; pendingText?: string; children: ReactNode;
}) {
  return <span className="action-label">
    <span aria-hidden={busy}>{children}</span>
    <span aria-hidden={!busy}>{pendingText}</span>
  </span>;
}
