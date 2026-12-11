import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import Image from "next/image";

const siteName = "";

export const metadata: Metadata = {
  title: `${siteName} · สมุดคู่สี`,
  description: "สำรวจคู่สีจากธรรมชาติ พร้อมรหัสสีสำหรับงานออกแบบ",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>
        <header className="masthead">
          <Link className="brand" href="/" aria-label={`${siteName} หน้าแรก`}>
            <Image src="/logo.png" alt="" width={160} height={48} />{siteName}
          </Link>
          <Link href="/#palettes">คลังคู่สี</Link>
        </header>
        {children}
      </body>
    </html>
  );
}
