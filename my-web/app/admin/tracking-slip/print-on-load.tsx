"use client";

import { useEffect } from "react";

export function PrintOnLoad() {
  useEffect(() => { window.print(); }, []);
  return <button className="button tracking-slip-print" type="button" onClick={() => window.print()}>พิมพ์อีกครั้ง</button>;
}
