"use client";

/** Last resort: the site's own frame failed. It replaces the whole document, so it carries its own styles. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return <html lang="th">
    <body style={{ margin: 0, background: "#F4F6F8", color: "#17324D", fontFamily: '"Leelawadee UI", Thonburi, Tahoma, sans-serif', lineHeight: 1.65 }}>
      <title>ระบบขัดข้อง | My Lab Scale</title>
      <main role="alert" style={{ boxSizing: "border-box", width: "min(36rem, 100% - 2rem)", margin: "12vh auto", padding: "1.75rem", background: "white", border: "1px solid #D5DDE4", borderRadius: 12 }}>
        <h1 style={{ margin: "0 0 .75rem", fontSize: "1.5rem", lineHeight: 1.3 }}>ขออภัย ระบบขัดข้องชั่วคราว</h1>
        <p style={{ margin: "0 0 1.25rem", color: "#4E5D6C" }}>กรุณารอสักครู่แล้วกดลองใหม่</p>
        <button type="button" onClick={() => retry()} style={{ minHeight: 46, padding: ".6rem 1.5rem", border: 0, borderRadius: 6, background: "#17324D", color: "white", font: "inherit", fontWeight: 700, cursor: "pointer" }}>ลองใหม่</button>
      </main>
    </body>
  </html>;
}
