import type { Metadata } from "next";
import { Suspense } from "react";
import { RepairWorkspace } from "./repairs/workspace";
import { login } from "./actions";
import { isAdmin } from "./session";

export const metadata: Metadata = {
  title: "ผู้ดูแลระบบ · ",
  robots: { index: false, follow: false },
};

async function AdminPanel({ searchParams }: PageProps<"/admin">) {
  if (!await isAdmin()) {
    const { error } = await searchParams;
    return (
      <section className="panel">
        <h1>เข้าสู่ระบบผู้ดูแล</h1>
        <form action={login} className="login-form">
          <label htmlFor="password">รหัสผ่านผู้ดูแล</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
          {error === "1" && <p role="alert">รหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง</p>}
          <button className="button" type="submit">เข้าสู่ระบบ</button>
        </form>
      </section>
    );
  }
  const { job, view } = await searchParams;
  return <RepairWorkspace selected={typeof job === "string" ? job : undefined} customerReview={view === "review"} />;
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="container admin">
    <Suspense fallback={<p>กำลังตรวจสอบสิทธิ์…</p>}><AdminPanel {...props} /></Suspense>
  </main>;
}
