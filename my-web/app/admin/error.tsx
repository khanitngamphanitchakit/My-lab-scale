"use client";

import { ErrorNotice } from "../error-notice";

/** Staff pages. A failed save also lands here, so it says to check before saving again. */
export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorNotice error={error} retry={retry} title="ระบบขัดข้อง เปิดหน้านี้ไม่ได้" home="/admin" homeLabel="กลับหน้าแรก">
    <p>กรุณาตรวจสอบอินเทอร์เน็ต รอสักครู่แล้วกดลองใหม่</p>
    <p>ถ้าเพิ่งกดบันทึก ให้เปิดใบงานดูก่อนว่าข้อมูลเข้าแล้วหรือยัง ก่อนบันทึกซ้ำ</p>
    <p>ถ้ายังไม่หาย ให้แจ้งผู้ดูแลระบบพร้อมรหัสอ้างอิงด้านล่าง (ถ้ามี)</p>
  </ErrorNotice>;
}
