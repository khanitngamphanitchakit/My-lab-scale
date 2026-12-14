/** The "ต้องทำตอนนี้" panel's heading when this person has nothing to do on the job. */
export function waitingTitle({ closed, waitingOn, role }: { closed: boolean; waitingOn: { title: string } | null; role: string }) {
  if (closed) return "ปิดงานแล้ว";
  return waitingOn?.title ?? `รอ${role}`;
}
