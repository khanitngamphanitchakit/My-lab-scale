import type { Metadata } from "next";
import { Suspense } from "react";
import { palettes } from "../palettes";
import { login, logout } from "./actions";
import { adminSession } from "./session";

export const metadata: Metadata = {
  title: "ผู้ดูแลระบบ · Tonebook",
  robots: { index: false, follow: false },
};

async function AdminPanel({ searchParams }: PageProps<"/admin">) {
  const session = await adminSession();
  if (!session.admin) {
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
  return (
    <section className="panel">
      <h1>ภาพรวมหลังบ้าน</h1>
      <h2>คู่สีที่เผยแพร่ ({palettes.length})</h2>
      <ul className="admin-list">{palettes.map(palette => (
        <li key={palette.name}>
          <span>{palette.name}</span>
          <span className="mini-swatches">{palette.colors.map(color =>
            <i key={color} style={{ backgroundColor: color }} />)}</span>
        </li>
      ))}</ul>
      <form action={logout}><button className="button" type="submit">ออกจากระบบ</button></form>
    </section>
  );
}

export default function AdminPage(props: PageProps<"/admin">) {
  return <main className="container admin">
    <Suspense fallback={<p>กำลังตรวจสอบสิทธิ์…</p>}><AdminPanel {...props} /></Suspense>
  </main>;
}
