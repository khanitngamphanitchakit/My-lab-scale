"use client";

import { deleteStaffAccount } from "./actions";
import { DeleteMenuItem } from "../row-menu";

/** The Delete item in a staff row's "⋮" menu; asks before deleting the account for good. */
export function DeleteAccount({username}: {username: string}) {
  return <form action={deleteStaffAccount.bind(null, username)} className="row-menu-form">
    <DeleteMenuItem question={`ลบบัญชี ${username} ถาวร?`} />
  </form>;
}
