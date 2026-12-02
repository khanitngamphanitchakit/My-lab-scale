import passwordPrompt from "@inquirer/password";
import { setAdminPassword } from "../lib/admin-db.mjs";

if (!process.stdin.isTTY) throw new Error("กรุณาเปิดคำสั่งนี้ใน Terminal");

function askPassword(message) {
  return passwordPrompt({
    message,
    mask: "*",
    theme: { style: { keysHelpTip: () => "กด Ctrl+T เพื่อแสดงหรือซ่อนรหัสผ่าน" } },
  }, { clearPromptOnDone: true });
}

try {
  while (true) {
    const password = await askPassword("ตั้งรหัสผ่านแอดมินใหม่");
    if (!password) {
      console.log("กรุณาพิมพ์รหัสผ่านก่อนกด Enter");
      continue;
    }
    if (await askPassword("พิมพ์รหัสเดิมอีกครั้งเพื่อยืนยัน") !== password) {
      console.log("รหัสทั้งสองครั้งไม่ตรงกัน กรุณาตั้งรหัสอีกครั้ง");
      continue;
    }
    await setAdminPassword(password);
    console.log("บันทึกรหัสผ่านแล้ว ใช้รหัสใหม่เข้าสู่หน้า /admin ได้เลย");
    break;
  }
} catch (error) {
  if (error.name !== "ExitPromptError") throw error;
  console.log("ยกเลิกการตั้งรหัสผ่าน");
  process.exitCode = 130;
}
