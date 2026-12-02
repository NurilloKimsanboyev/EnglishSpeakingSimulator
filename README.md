# Multilevel Speaking Simulyator (Next.js)

O‘zbekiston Multilevel (CEFR) imtihonining Speaking bo‘limi uchun demo-imtihon.

- **Imtihon:** rasmiy formatdagidek ketma-ket, rasmiy vaqtlar bilan o‘tadi.
- **Yozib olish:** har bir javob alohida yozib olinadi va MP3 formatiga o‘giriladi.
- **Telegram:** natija foydalanuvchiga **har bir javobning audio yozuvi savoli bilan** yuboriladi.
- **AI baholash:** uchun tayyor joy qoldirilgan (`lib/ai`). U ulanganda ball, daraja va namunaviy javoblar o‘zi saytda ham, Telegram’da ham chiqadi.

Vercel’ga joylash bo‘yicha qadamlar: **DEPLOY.md**.

## Kompyuterda ishga tushirish

Kerak: **Node.js 20.9+**.

```bash
npm install
cp .env.example .env.local     # TELEGRAM_BOT_TOKEN ni yozing (ixtiyoriy)
npm run dev
```

Konsolda **admin havolasi** chiqadi (`http://localhost:3000/l/...`). Uni oching. Ochilgan admin panelda:

- **Foydalanuvchilar** bo‘limida foydalanuvchi qo‘shib, uning shaxsiy havolasini oling;
- **Rasmlar** bo‘limida “Rasmlarni yuklab olish” tugmasini bir marta bosing.

Redis va Blob sozlanmagan bo‘lsa, ma’lumotlar va audio fayllar `.data/` papkasiga yoziladi. Bu rejim faqat sinab ko‘rish uchun.

### Telegram’ni lokal sinash

Lokal kompyuterda webhook ishlamaydi (Telegram faqat `https` manzilga yoza oladi). Buning o‘rniga:

1. Foydalanuvchi saytda **Telegram’ga ulash** tugmasini bosadi va botda **Start** ni bosadi.
2. Siz admin panelda **Xabarlarni tekshirish** tugmasini bosasiz. Shundan keyin foydalanuvchi ulangan bo‘ladi.

## Qanday ishlaydi

1. **Kirish.** Foydalanuvchi shaxsiy havola (`/l/<token>`) bilan kiradi. Havola bir marta ochilgach, brauzer uni eslab qoladi.
2. **Testni boshlash.** “Imtihonni boshlash” bosilganda server test yaratadi va shu paytda kunlik limit tekshiriladi.
3. **Imtihon.** Ekranda faqat savol, sekundomer, tepada bosqichlar xaritasi va pastda mikrofon paneli qoladi. Savollar o‘z vaqti bilan ketma-ket almashadi, orqaga qaytib bo‘lmaydi. Favqulodda to‘xtatish: **Esc tugmasini tez ikki marta** bosish.
4. **Saqlash.** Test tugagach, javoblar brauzerda MP3’ga o‘giriladi va to‘g‘ridan-to‘g‘ri Vercel Blob’ga yuklanadi. Yuklashda xato bo‘lsa, yozuvlar sahifada saqlanib turadi va **Qayta urinish** tugmasi chiqadi.
5. **Yuborish.** Server testni saqlaydi, so‘ng fonda quyidagilarni bajaradi: AI baholash (ulangan bo‘lsa) va Telegram’ga yuborish. Telegram’ga quyidagilar boradi:
   - sarlavha xabari;
   - har bir javobning audiosi, izohida savol bilan;
   - AI tahlili (ulangan bo‘lsa).

   Admin o‘z Telegram’ini ulasa, barcha natijalarning nusxasi unga ham boradi.

6. **Telegram keyin ulansa.** Foydalanuvchi Telegram’ni testdan keyin ulasa, natija sahifasidagi **Telegram’ga yuborish** tugmasi bilan o‘sha testni yuborish mumkin.

## AI baholashni ulash (keyinroq)

Hamma narsa tayyor. Faqat provayderning o‘zini yozish qoldi:

| Fayl | Nima bor |
|---|---|
| `lib/ai/index.ts` | provayder interfeysi (`AiProvider`) va ro‘yxat |
| `lib/ai/providers/gemini.ts` | **zaxira joy**: ulash rejasi izohda yozilgan |
| `lib/ai/prompt.ts` | imtihonchi ko‘rsatmasi va javob JSON sxemasi (butun test **bitta so‘rovda**) |
| `lib/ai/rubric.ts` | 75 ballik taqsimot va mezonlar |
| `lib/ai/providers/mock.ts` | sinov provayderi: `AI_PROVIDER=mock` qilsangiz soxta ballar bilan natija ko‘rinishini tekshirasiz |

Ulangandan keyin quyidagilar o‘zgarishsiz ishlaydi:
- natija sahifasi;
- Telegram’dagi tahlil xabarlari (transkript, mezonlar, xatolar, namunaviy javob);
- admin paneldagi **Baholash** tugmasi (eski testlarni qayta baholash).

**Ballar taqsimoti:**

| Bo‘lim | Maks. ball |
|---|---|
| Part 1.1 | 4 + 4 + 4 = 12 |
| Part 1.2 | 7 + 5 + 5 = 17 |
| Part 2 | 21 |
| Part 3 | 25 |
| **Jami** | **75** |

**Mezonlar va ularning ulushi (har biri 0–5):**

| Mezon | Ulushi |
|---|---|
| Topshiriqni bajarish | 25% |
| Ravonlik | 20% |
| Lug‘at | 20% |
| Grammatika | 20% |
| Talaffuz | 15% |

**Daraja:**

| Daraja | Ball |
|---|---|
| B1 | 38–50 |
| B2 | 51–64 |
| C1 | 65–75 |

## Loyiha tuzilishi

```
app/
  page.tsx                  imtihon sahifasi
  r/[id]/page.tsx           natija sahifasi
  admin/page.tsx            admin panel
  l/[token]/route.ts        shaxsiy havola → cookie
  api/…                     testlar, yuklash, Telegram webhook, admin API
components/                 ExamApp, ResultView, AdminApp, TelegramConnect
lib/
  db.ts                     Upstash Redis (REST) yoki lokal fayl
  files.ts                  Vercel Blob yoki lokal fayl
  exams.ts                  test: boshlash → yakunlash → AI + Telegram
  telegram.ts               bot: ulash, webhook, audio va matnlarni yuborish
  users.ts, auth.ts         foydalanuvchilar, havolalar, limitlar
  ai/                       AI uchun zaxira joy
  client/                   brauzer: mikrofon, MP3, ovozli o‘qish, yuklash
data/questions.json         savollar bazasi (60 + 20×3 + 22×3 + 22)
```
