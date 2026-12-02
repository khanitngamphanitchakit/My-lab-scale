import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tonebook · สมุดคู่สี",
  description: "สำรวจคู่สีจากธรรมชาติ พร้อมรหัสสีสำหรับงานออกแบบ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>
        <header className="masthead">
          <Link className="brand" href="/" aria-label="Tonebook หน้าแรก">
            <span className="mark" aria-hidden="true">✳</span> Tonebook
          </Link>
          <Link href="/#palettes">คลังคู่สี</Link>
        </header>
        {children}
      </body>
    </html>
  );
}
