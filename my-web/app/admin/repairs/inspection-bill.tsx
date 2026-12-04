"use client";

import { bahtWords, money, quotationCompany } from "./quotation";

export function InspectionBill({number, jobNumber, company, equipment, date, fee}: {
  number: string; jobNumber: string; company: string; equipment: string; date: string; fee: number;
}) {
  return <div className="surface">
    <article className="quotation-paper">
      <strong>{quotationCompany.name}</strong>
      <h1>ใบแจ้งหนี้ค่าตรวจเช็ค</h1>
      <p>เลขที่ {number} · วันที่ {new Intl.DateTimeFormat("th-TH",{timeZone:"Asia/Bangkok"}).format(new Date(date))}</p>
      <p>ลูกค้า {company} · เลข Job {jobNumber}</p>
      <table className="quote-items"><thead><tr><th>รายการ</th><th>จำนวนเงิน (บาท)</th></tr></thead>
        <tbody><tr><td>ค่าตรวจเช็ค {equipment}</td><td>{money(fee)}</td></tr>
          <tr><th>ยอดสุทธิ</th><td>{money(fee)}</td></tr></tbody></table>
      <p>{bahtWords(fee)}</p>
    </article>
    <button className="button" type="button" onClick={() => window.print()}>พิมพ์บิลค่าตรวจเช็ค</button>
  </div>;
}
