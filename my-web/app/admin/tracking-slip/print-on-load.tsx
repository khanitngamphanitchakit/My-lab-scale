"use client";

import { useEffect } from "react";
import { printWhenFontsReady } from "./print-when-ready";

export function PrintOnLoad() {
  useEffect(() => { void printWhenFontsReady(document, () => window.print()); }, []);
  return <button className="button tracking-slip-print" type="button" onClick={() => window.print()}>พิมพ์อีกครั้ง</button>;
}
