"use client";

import { useState } from "react";
import { deleteStaffAccount } from "./actions";

export function DeleteAccount({username}: {username: string}) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button className="repair-link" type="button" aria-label={`ลบบัญชี ${username}`}
    onClick={() => setConfirming(true)}>ลบบัญชี</button>;

  return <form action={deleteStaffAccount.bind(null, username)}>
    <p>ลบบัญชี {username} ถาวร?</p>
    <div className="job-actions">
      <button className="ghost-button" type="submit">ยืนยันลบบัญชี</button>
      <button className="repair-link" type="button" onClick={() => setConfirming(false)}>ยกเลิก</button>
    </div>
  </form>;
}
