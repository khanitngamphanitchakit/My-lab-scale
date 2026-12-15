"use client";

import { ErrorNotice } from "./error-notice";

/** Customers' pages (/track): the page failed to load, usually because the database could not be reached. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorNotice error={error} retry={retry} title="ขออภัย เปิดหน้านี้ไม่ได้ในขณะนี้" home="/track" homeLabel="กรอกรหัสติดตามใหม่">
    <p>ระบบขัดข้องชั่วคราว กรุณารอสักครู่แล้วกดลองใหม่</p>
  </ErrorNotice>;
}
