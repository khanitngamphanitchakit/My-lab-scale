import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import Image from "next/image";
import { Prompt, Sarabun } from "next/font/google";

// Sarabun for text, tables and forms; Prompt for headings, buttons and status labels (see globals.css).
// next/font serves the files from this site, so every computer and phone shows the same letters.
const sarabun = Sarabun({ subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-sarabun", display: "swap" });
const prompt = Prompt({ subsets: ["thai", "latin"], weight: ["500", "600", "700"], variable: "--font-prompt", display: "swap" });

const siteName = "";

export const metadata: Metadata = {
  title: "My Lab Scale",
  description: "ติดตามงานซ่อมเครื่องมือห้องแล็บกับ My Lab Scale",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${sarabun.variable} ${prompt.variable}`}>
      <body>
        <header className="masthead">
          <Link className="brand" href="/" aria-label={`${siteName} หน้าแรก`}>
            <Image src="/logo.png" alt="" width={160} height={48} />{siteName}
          </Link>
        </header>
        {children}
      </body>
    </html>
  );
}
