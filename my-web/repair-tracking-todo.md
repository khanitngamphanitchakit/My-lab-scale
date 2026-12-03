# สรุปงานที่ต้องทำ: ระบบติดตามงานซ่อม (Repair Tracking System)

## 1. เป้าหมาย

ระบบ **ติดตามสถานะงานซ่อม** ให้แต่ละ Role รายงานว่างานถึงขั้นตอนไหนแล้ว ตั้งแต่รับเข้าซ่อมจนถึงปิดงาน และให้ลูกค้าตรวจสอบสถานะได้เองผ่านหน้า `/track` โดยไม่ต้องล็อกอิน

**หลักการ:** เน้นการติดตามสถานะ ไม่ใช่ระบบ ERP เต็มรูปแบบ (สต็อก/บัญชีละเอียดเลื่อนไปเฟสถัดไป)

**Stack:** Supabase (PostgreSQL + Auth + RLS + Realtime)

---

## 2. Workflow 8 ขั้นตอน และ Role ที่รับผิดชอบ

| # | ขั้นตอน | Role | สถานะในระบบ | เอกสารที่แนบ |
|---|---|---|---|---|
| 1 | รับแจ้งและตรวจรับ | Admin/CS | `PENDING_RECEIVE` → `CHECKED_IN` | ใบรับซ่อม (Job Order) |
| 2 | ประเมินราคา | Technician + Sales | `INSPECTING` → `WAITING_APPROVAL` → `APPROVED` | ใบเสนอราคา |
| 3 | จัดการอะไหล่ | Purchasing + Warehouse | `WAITING_PARTS` → `REPAIRING` | ใบเบิกอะไหล่ / PO |
| 4 | ซ่อมและ QC | Technician + QC (คนเดียวกันได้) | `REPAIRING` → `QC` → `READY` | QC Checklist |
| 5 | แจ้งซ่อมเสร็จ | Admin/CS | `READY` (บันทึกวันนัด + แจ้งลูกค้า) | แจ้งเตือน Line/โทร |
| 6 | ส่งมอบเครื่อง | Delivery / เจ้าหน้าที่รับมอบของบริษัท | `READY` → `DELIVERED` | ใบส่งของ / ใบตรวจรับ |
| 7 | วางบิล/ชำระเงิน | Finance | `DELIVERED` → `BILLING` | Invoice, ใบวางบิล, ใบเสร็จ |
| 8 | ปิดงาน | Finance หรือ Admin | `BILLING` → `CLOSED` (ต้อง `PAID`) | บันทึกสถานะ |

**Role เพิ่มเติม:** Manager (override สถานะกรณีพิเศษ ต้องระบุเหตุผล)

**สายงานยกเลิก:** `CANCELLED` → `RETURNING` (Delivery ส่งเครื่องคืน)

---

## 3. กฎการเปลี่ยนสถานะ (`status_transitions`)

| จาก | ไป | Role ที่กดได้ |
|---|---|---|
| `PENDING_RECEIVE` | `CHECKED_IN` | ADMIN |
| `CHECKED_IN` | `INSPECTING` | TECHNICIAN |
| `INSPECTING` | `WAITING_APPROVAL` | TECHNICIAN, SALES |
| `INSPECTING` | `APPROVED` (ประกัน/ฟรี) | TECHNICIAN |
| `WAITING_APPROVAL` | `APPROVED` / `CANCELLED` | SALES |
| `APPROVED` | `WAITING_PARTS` | WAREHOUSE, PURCHASING |
| `APPROVED` / `WAITING_PARTS` | `REPAIRING` | WAREHOUSE, PURCHASING |
| `REPAIRING` | `QC` | TECHNICIAN |
| `QC` | `READY` / `REPAIRING` | QC |
| `READY` | `DELIVERED` | DELIVERY |
| `DELIVERED` | `BILLING` | FINANCE |
| `BILLING` | `CLOSED` | FINANCE, ADMIN (ต้อง `PAID`) |
| `CANCELLED` | `RETURNING` | DELIVERY |
| ทุกสถานะ | ใดก็ได้ (พร้อมเหตุผล) | MANAGER |

---

## 4. โครงสร้างฐานข้อมูล (MVP)

- [ ] `profiles` — ผู้ใช้ + `user_role[]` (เพิ่มค่า `PURCHASING`)
- [ ] `customers` — ชื่อ, เบอร์โทร, อีเมล, ประเภทการชำระเงิน
- [ ] `jobs` — เลข Job, ข้อมูลเครื่อง, อาการ, `current_status`, `payment_status`, ช่างผู้รับผิดชอบ, `notified_at`, `delivery_appointment`
- [ ] `job_status_logs` — จากสถานะ/ไปสถานะ, ใคร, ข้อความถึงลูกค้า, บันทึกภายใน, `is_override`
- [ ] `status_transitions` — กฎ Role ที่เปลี่ยนสถานะได้
- [ ] `job_documents` — `job_id`, `doc_type`, `file_url`, `uploaded_by`, `created_at` (เก็บเอกสารทุกประเภทในตารางเดียว)

**เลื่อนไปเฟสถัดไป:** `parts`/`job_parts` (สต็อก), `quotation_items`, `payments` หลายรายการ, LINE แจ้งเตือนอัตโนมัติ

---

## 5. กฎทางธุรกิจและความปลอดภัย

- [ ] **RLS:** พนักงานเห็นข้อมูลผ่านระบบเท่านั้น ลูกค้าทั่วไปเข้าตารางตรงไม่ได้
- [ ] **`change_job_status()`:** ทุกการเปลี่ยนสถานะผ่านฟังก์ชันนี้ เช็กสิทธิ์จาก `status_transitions` ป้องกันกดข้ามขั้น และเขียน log ทุกครั้ง
- [ ] **ปิดงานเมื่อชำระครบ** ฐานข้อมูลต้องตรวจว่า `payment_status = PAID` ก่อนเข้า `CLOSED` โดยผู้ที่บันทึกรับชำระสามารถปิดใบงานเดียวกันได้ตามสิทธิ์ในตารางข้อ 3
- [ ] **`track_job(job_no, phone_last4)`:** ลูกค้าดูสถานะ/Timeline ได้โดยไม่ล็อกอิน แสดงเฉพาะ "ข้อความถึงลูกค้า" เท่านั้น
- [ ] **Rate limit** ให้ `track_job` กัน brute-force (เบอร์ท้าย 4 หลักเดาง่าย)
- [ ] **Override ของ Manager** ต้องระบุเหตุผลและบันทึก `is_override = true`

---

## 6. หน้าจอที่ต้องทำ

| หน้า | ผู้ใช้ | หน้าที่ |
|---|---|---|
| Check-in Form | Admin | ค้น/สร้างลูกค้า, กรอกข้อมูลเครื่อง/อาการ, ออกเลข Job, พิมพ์ใบรับซ่อม |
| Job Board (คิวงานของฉัน) | ทุก Role | แสดงงานในสถานะที่ Role นั้นรับผิดชอบ + ปุ่มส่งต่อ |
| Job Detail | ทุก Role | ข้อมูลงาน, Timeline, เอกสารแนบ, ปุ่มเปลี่ยนสถานะ, ช่องโน้ต |
| Overview | Manager | จำนวนงานแต่ละสถานะ, งานค้างนาน |
| `/track` | ลูกค้า | กรอกเลข Job + เบอร์ท้าย 4 หลัก → Stepper แสดงความคืบหน้า |

**แนวทาง:** ทำ `<JobActionBar>` เป็น component เดียว ดึงปุ่มที่ทำได้จาก `status_transitions` (เช่น RPC `get_allowed_transitions(job_id)`) เพื่อไม่ต้อง hard-code ตาม Role

**สถานะแสดงลูกค้า:** แปลงเป็นภาษาไทยที่เข้าใจง่าย (เช่น `WAITING_PARTS` → "กำลังรออะไหล่")

---

## 7. ลำดับการพัฒนา (Roadmap)

### เฟส 1: ฐานข้อมูล
- [ ] สร้าง enums (`user_role`, `job_status`, `payment_status`)
- [ ] สร้าง 6 ตารางใน MVP
- [ ] Seed ข้อมูล `status_transitions` ตามตารางหัวข้อ 3
- [ ] เขียน `change_job_status()` + trigger เช็ก `PAID` ก่อน `CLOSED`
- [ ] เขียน RLS policy ต่อตาราง

### เฟส 2: Authentication และ Role
- [ ] ตั้งค่า Supabase Auth
- [ ] จัดการ Role ใน `profiles`
- [ ] Guard หน้าจอตาม Role

### เฟส 3: Core Features
- [ ] Check-in Form + ออกเลข Job
- [ ] Job Board + Job Detail + ปุ่มเปลี่ยนสถานะ
- [ ] อัปโหลดเอกสารแนบ (`job_documents`)
- [ ] บันทึกการแจ้งลูกค้า + วันนัดส่งมอบ (ขั้นที่ 5)

### เฟส 4: หน้าลูกค้าและ Dashboard
- [ ] `/track` พร้อม Stepper + `track_job()` + rate limit
- [ ] Manager Overview (Realtime)

### เฟส 5: ทดสอบ
- [ ] ทดสอบสิทธิ์รายสถานะต่อ Role (กดข้ามขั้น/Role ผิดต้องถูกปฏิเสธ)
- [ ] ทดสอบ flow เต็ม `PENDING_RECEIVE` → `CLOSED`
- [ ] ทดสอบ flow ยกเลิกและส่งคืน
- [ ] ทดสอบไม่ให้ข้อมูลภายในหลุดใน `/track`

### เฟสถัดไป (หลัง MVP)
- [ ] LINE แจ้งเตือนอัตโนมัติ
- [ ] ระบบสต็อกอะไหล่ (`parts`, `job_parts`)
- [ ] ใบเสนอราคาแบบรายการ + versioning
- [ ] ชำระเงินหลายงวด + ลูกหนี้ตามอายุหนี้

---

## 8. ประเด็นตัดสินใจและข้อสรุป

1. **`WAITING_PARTS` บังคับไหม?** ถ้างานไม่ใช้อะไหล่ ให้ `APPROVED` → `REPAIRING` ข้ามได้หรือไม่
2. **ย้อนสถานะ:** ให้เฉพาะ Manager ย้อนพร้อมเหตุผลใช่หรือไม่
3. **งานประกัน/ฟรี:** ข้าม `WAITING_APPROVAL` และตั้ง `payment_status = PAID` อัตโนมัติหรือไม่
4. **ยืนยันแล้ว — เจ้าหน้าที่รับมอบ** ในขั้นที่ 6 เป็นพนักงานภายในบริษัท ใช้สิทธิ์ `DELIVERY` เพื่อบันทึกการส่งมอบเครื่อง
5. **`CANCELLED` / `RETURNING`:** หลังส่งคืนเครื่องแล้วจบที่สถานะใด (เสนอเพิ่ม `RETURNING` → `CLOSED`) และใครเป็นคนปิด
6. **ยืนยันแล้ว — การรับเงินและปิดงาน** พนักงานคนเดียวกันสามารถบันทึกรับชำระและปิดใบงานได้เมื่อชำระครบ รวมถึงกรณีที่ถือทั้งบทบาท Admin และ Finance
7. **ยืนยันแล้ว — ผู้ซ่อมและผู้ตรวจ QC** พนักงานคนเดียวกันสามารถทำทั้งสองหน้าที่ในใบงานเดียวกันได้ โดยยังต้องบันทึกผล QC ตามขั้นตอน
