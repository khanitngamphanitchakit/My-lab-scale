This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

### ระบบพนักงานและฐานข้อมูล Supabase

ตั้ง Root Directory ของโปรเจกต์ Vercel เป็น `my-web` แล้วเพิ่มค่าต่อไปนี้ใน **Settings → Environment Variables** ของ Production

| ชื่อ | ค่า |
| --- | --- |
| `SUPABASE_DB_URL` | URI จาก **Supabase → Connect → Transaction pooler** (พอร์ต 6543) ใส่รหัสผ่านฐานข้อมูลจริง และใช้ URL encoding สำหรับอักขระพิเศษในรหัสผ่าน หากเชื่อมผ่าน Vercel Integration ใช้ `POSTGRES_URL` ได้ |
| `SESSION_SECRET` | ค่าสุ่มลับอย่างน้อย 32 ตัวอักษร ใช้ค่าเดิมตลอดการ deploy เพื่อให้เซสชันเดิมยังใช้งานได้ |

หลังบันทึกค่า ให้ deploy ใหม่แล้วเข้า `/admin` ด้วยชื่อผู้ใช้และรหัสผ่านพนักงานเดิม ทั้งสองค่าเป็นความลับฝั่งเซิร์ฟเวอร์ โปรเจกต์ใช้ตารางบัญชีใน schema `mls_private` และใช้คุกกี้เซสชันเดิมของแอป

การแก้ไข schema สำหรับ Supabase อยู่ใน `supabase/migrations` หากใช้ฐานใหม่ ให้รัน migration ก่อนใช้งาน แล้วตั้งบัญชีแอดมินด้วย `npm run admin:password` โดยกำหนด URI ของฐานนั้นใน `.env.local` ก่อน สำหรับการพัฒนาในเครื่องที่ไม่ได้กำหนด URI แอปจะใช้ฐาน SQLite เดิม

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
