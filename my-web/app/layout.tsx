import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import Image from "next/image";
import { IBM_Plex_Sans_Thai, Prompt, Sarabun } from "next/font/google";

// IBM Plex Sans Thai for every screen. next/font serves the files from this site, so every computer and phone shows the same letters.
const plex = IBM_Plex_Sans_Thai({ subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex", display: "swap" });
// Sarabun and Prompt only for the printed tracking slip, which keeps its original look; not preloaded, so other pages never fetch them.
const sarabun = Sarabun({ subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-sarabun", display: "swap", preload: false });
const prompt = Prompt({ subsets: ["thai", "latin"], weight: ["500", "600", "700"], variable: "--font-prompt", display: "swap", preload: false });

const siteName = "";

export const metadata: Metadata = {
  title: "My Lab Scale",
  description: "ติดตามงานซ่อมเครื่องมือห้องแล็บกับ My Lab Scale",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${plex.variable} ${sarabun.variable} ${prompt.variable}`}>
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
