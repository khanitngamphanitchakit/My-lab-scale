import { Workbook, type CellValue } from "exceljs";
import {
  bahtWords, calculateQuote, contactFields, documentFields, isFlatFee, lineHasVat,
  quotationColumns, quotationCompany, quotationCondition, quoteDeposit, quoteLabel, showsQuoteField, type Quotation,
} from "./quotation";

const currencyFormat = "#,##0.00";

async function readImage(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Cannot load quotation image");
  return response.arrayBuffer();
}

export async function downloadQuotation(quote: Quotation) {
  const totals = calculateQuote(quote);
  if (!totals) throw new Error("Invalid quotation amounts");
  const [logo, signature] = await Promise.all([readImage("/logo.png"), readImage("/admin/signature")]);
  const book = new Workbook();
  const sheet = book.addWorksheet("ใบเสนอราคา", {
    views: [{showGridLines: false}],
    pageSetup: {paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0},
  });
  sheet.columns = [9, 38, 10, 10, 15, 14, 15, 18].map(width => ({width}));

  function merged(row: number, start: number, end: number, value: CellValue) {
    sheet.mergeCells(row, start, row, end);
    const cell = sheet.getCell(row, start);
    cell.value = value;
    cell.alignment = {vertical: "middle", wrapText: true};
    return cell;
  }
  merged(1, 2, 8, quotationCompany.name).font = {bold: true, size: 16};
  sheet.getRow(1).height = 23;
  quotationCompany.details.forEach((text, index) => merged(index + 2, 2, 8, text));
  sheet.addImage(book.addImage({buffer: logo, extension: "png"}), {
    tl: {col: 0, row: 0.7}, ext: {width: 62, height: 26},
  });
  const title = merged(5, 1, 8, "ใบเสนอราคา");
  title.font = {bold: true, size: 18};
  title.alignment = {horizontal: "center"};
  sheet.getRow(5).height = 30;

  const documentKeys = Object.keys(documentFields) as (keyof typeof documentFields)[];
  const contactKeys = Object.keys(contactFields) as (keyof typeof contactFields)[];
  contactKeys.forEach((key, index) => {
    const row = index + 6;
    const docKey = documentKeys[index];
    const value = docKey === "date" ? new Intl.DateTimeFormat("th-TH", {timeZone: "UTC"}).format(new Date(quote.date)) : docKey === "number" ? quoteLabel(quote) : quote[docKey];
    const left = contactFields[key] + ": " + quote[key];
    const right = documentFields[docKey] + ": " + value;
    merged(row, 1, 4, left);
    merged(row, 5, 8, right);
    sheet.getRow(row).height = Math.min(409, 17 * Math.max(wrappedLines(left, 55), wrappedLines(right, 50)));
  });
  const header = sheet.addRow(quotationColumns);
  header.height = 22;
  header.eachCell(cell => {
    cell.font = {bold: true, color: {argb: "FFFFFFFF"}};
    cell.fill = {type: "pattern", pattern: "solid", fgColor: {argb: "FF548235"}};
    cell.alignment = {horizontal: "center", vertical: "middle"};
  });
  quote.lines.forEach((line, index) => {
    const flat = isFlatFee(line);
    const description = line.description + "\n" + (lineHasVat(line, quote) ? "คิด VAT 7%" : "ไม่คิด VAT");
    const row = sheet.addRow([
      index + 1, description, flat ? null : Number(line.quantity), flat ? null : line.unit,
      flat ? null : Number(line.price), Number(line.percent) / 100 || null,
      Number(line.discount) || null, totals.amounts[index] / 100,
    ]);
    row.getCell(2).alignment = {wrapText: true, vertical: "top"};
    row.height = Math.min(409, wrappedLines(description, 32) * 17);
    row.getCell(6).numFmt = "0.##%";
    for (const col of [5, 7, 8]) row.getCell(col).numFmt = currencyFormat;
    for (let col = 1; col <= 8; col++) row.getCell(col).border = {bottom: {style: "hair"}};
  });

  const terms = [
    quote.promotion && "โปรโมชั่น: " + quote.promotion,
    quote.warranty && "การรับประกัน: " + quote.warranty,
    showsQuoteField(quote, "delivery") && "กำหนดส่งสินค้า: " + quote.delivery,
    showsQuoteField(quote, "notes") && "หมายเหตุ: " + quote.notes,
  ].filter((text): text is string => typeof text === "string" && text.length > 0);
  const deposit = quoteDeposit(quote);
  const summary: [string, number][] = [
    ["รวม", totals.subtotal], ["ส่วนลด", totals.discount], ["มูลค่าสินค้า", totals.base],
    ["ภาษีมูลค่าเพิ่ม 7%", totals.vat], ["สุทธิ", totals.total],
  ];
  if (deposit) summary.push([`มัดจำ (${deposit.method})`, deposit.amount_satang]);
  summary.forEach(([label, amount], index) => {
    const row = sheet.rowCount + 1;
    const text = terms[index] ?? "";
    merged(row, 1, 5, index === 4 ? bahtWords(totals.total) : text);
    merged(row, 6, 7, label);
    const amountCell = sheet.getCell(row, 8);
    amountCell.value = amount / 100;
    amountCell.numFmt = currencyFormat;
    sheet.getRow(row).height = Math.min(409, wrappedLines(text, 65) * 18);
    if (index === 4) sheet.getRow(row).font = {bold: true};
  });
  const conditionRow = sheet.rowCount + 1;
  merged(conditionRow, 1, 8, quotationCondition);
  sheet.getRow(conditionRow).height = 32;
  const footer = [
    ["ลูกค้า", "MLS"], ["", ""], ["ผู้อนุมัติสั่งซื้อ", "กรรมการบริษัท"],
    ["วันที่: __________________", "T: 0878718915"],
  ];
  footer.forEach(([left, right], index) => {
    const row = conditionRow + index + 1;
    for (const cell of [merged(row, 1, 4, left), merged(row, 5, 8, right)]) {
      cell.alignment = {horizontal: "center", vertical: "middle"};
      if (index === 1) cell.border = {bottom: {style: "thin"}};
    }
    sheet.getRow(row).height = index === 1 ? 33 : 17;
  });
  sheet.addImage(book.addImage({buffer: signature, extension: "png"}), {
    tl: {col: 5.65, row: conditionRow + 1}, ext: {width: 100, height: 41},
  });
  const bytes = await book.xlsx.writeBuffer();
  const blob = new Blob([bytes], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "ใบเสนอราคา-" + quoteLabel(quote).replace(/[<>:"/\\|?*]/g, "-").slice(0, 100) + ".xlsx";
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function wrappedLines(text: string, width: number) {
  return text.split("\n").reduce((lines, part) => lines + Math.max(1, Math.ceil(part.length / width)), 0);
}
