/**
 * Imagine City — รับข้อมูลจากเว็บลง Google Sheets
 * (ไฟล์นี้ไม่ได้อัปขึ้น Vercel — ใช้วางใน Google Apps Script)
 *
 * วิธีติดตั้ง
 * 1. สร้าง Google Sheet ใหม่ → ส่วนขยาย → Apps Script → วางโค้ดนี้ → บันทึก
 * 2. ทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่ → ประเภท "เว็บแอป"
 *    ดำเนินการในฐานะ: ฉัน / ผู้มีสิทธิ์เข้าถึง: ทุกคน → อนุญาตสิทธิ์
 * 3. คัดลอก URL ที่ลงท้าย /exec ไปใส่ SHEET_URL ใน data.js
 * 4. แก้โค้ดนี้ภายหลัง ต้อง "จัดการการทำให้ใช้งานได้ → แก้ไข → เวอร์ชันใหม่" ทุกครั้ง
 *
 * - type "result" → แท็บ "results"  (ผลควิซ + บัตรผ่าน ถ้าน้องยินยอม)
 * - type "signup" → แท็บ "signups"  (สมัครสมาชิก)
 * หัวตารางสร้างให้อัตโนมัติ ถ้ามีช่องใหม่จะเพิ่มคอลัมน์ต่อท้ายให้
 */
const ALLOWED_TYPES = { result: "results", signup: "signups" };

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    const sheetName = ALLOWED_TYPES[data.type];
    if (!sheetName) return out({ ok: false, error: "unknown type" });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);

    let headers = sheet.getLastColumn() > 0
      ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      : [];
    const keys = ["timestamp", ...Object.keys(data).filter((k) => k !== "timestamp" && k !== "type")];
    const missing = keys.filter((k) => !headers.includes(k));
    if (missing.length) {
      sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
      headers = headers.concat(missing);
      sheet.setFrozenRows(1);
    }

    // กันสูตรอันตรายในสเปรดชีต (เช่น =IMPORTXML) จากข้อความที่น้องพิมพ์
    const safe = (v) => {
      const s = v === undefined || v === null ? "" : String(v).slice(0, 500);
      return /^[=+\-@]/.test(s) ? "'" + s : s;
    };
    sheet.appendRow(headers.map((h) => safe(data[h])));
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out({ ok: true, message: "Imagine City endpoint is running" });
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
