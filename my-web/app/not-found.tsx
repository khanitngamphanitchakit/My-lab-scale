import type { Metadata } from "next";
import Link from "next/link";
import "./notice.css";

export const metadata: Metadata = { title: "ไม่พบหน้านี้ | My Lab Scale" };

export default function NotFound() {
  return <main className="notice">
    <div className="notice-card">
      <h1>ไม่พบหน้านี้</h1>
      <p>ลิงก์อาจไม่ครบหรือพิมพ์ผิด ถ้าต้องการดูสถานะงานซ่อม ให้สแกน QR บนใบติดตามอีกครั้ง หรือกรอกรหัสติดตามเอง</p>
      <div className="notice-actions"><Link className="button" href="/track">ไปหน้าติดตามงานซ่อม</Link></div>
    </div>
  </main>;
}
