# Vercel’ga joylash va Telegram botni ulash

Kerak bo‘ladi:
- **GitHub** akkaunti (loyiha shu yerga yuklanadi);
- **Vercel** akkaunti (bepul Hobby tarifi yetadi);
- **Telegram** akkaunti.

Vaqt: taxminan 20–30 daqiqa.

## 1. Telegram bot yarating

1. Telegram’da **@BotFather** ni oching va `/newbot` buyrug‘ini yuboring.
2. Botga nom bering, so‘ng `_bot` bilan tugaydigan username tanlang.
3. BotFather bergan **tokenni** (`123456:ABC...`) saqlab qo‘ying. Uni hech kimga bermang.

## 2. Loyihani GitHub’ga yuklang

```bash
cd multilevel-speaking
git init && git add . && git commit -m "Multilevel Speaking"
```

GitHub’da yangi **private** repo oching va ko‘rsatilgan `git remote add …` hamda `git push` buyruqlarini bajaring.

## 3. Vercel’da loyiha yarating

1. vercel.com → **Add New → Project** → GitHub repongizni tanlang → **Import**.
2. Framework avtomatik **Next.js** deb aniqlanadi. Hozircha **Deploy** bosmang: avval saqlash joylari va o‘zgaruvchilarni qo‘shamiz. Agar bosib yuborgan bo‘lsangiz ham muammo yo‘q, keyinroq **Redeploy** qilinadi.

## 4. Saqlash joylarini ulang

Loyiha sahifasida **Storage** bo‘limiga o‘ting:

1. **Blob → Create** → access: **Public** → loyihaga ulang. Bu `BLOB_READ_WRITE_TOKEN` o‘zgaruvchisini qo‘shadi. Audio fayllar shu yerga yuklanadi: fayl manzillari tasodifiy bo‘lgani uchun ularni taxmin qilib topib bo‘lmaydi.
2. **Marketplace → Upstash → Redis → Create** → bepul tarif → loyihaga ulang. Bu `KV_REST_API_URL` va `KV_REST_API_TOKEN` o‘zgaruvchilarini qo‘shadi. Foydalanuvchilar, havolalar va testlar shu yerda saqlanadi.

## 5. Muhit o‘zgaruvchilarini qo‘shing

**Settings → Environment Variables** bo‘limida qo‘shing:

| Nomi | Qiymati |
|---|---|
| `ADMIN_TOKEN` | uzun tasodifiy satr (pastga qarang) |
| `TELEGRAM_BOT_TOKEN` | BotFather bergan token |
| `DEFAULT_DAILY_LIMIT` | `3` (yoki o‘zingiz xohlagan son; `0` = cheklovsiz) |
| `AI_PROVIDER` | `none` (AI keyinroq ulanadi) |

`ADMIN_TOKEN` uchun tasodifiy satrni Terminal’da quyidagi buyruq bilan yarating:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
```

So‘ng **Deployments → … → Redeploy** qiling. Yangi o‘zgaruvchilar faqat qayta deploy qilingandan keyin kuchga kiradi.

## 6. Admin panelga kiring va botni ulang

1. Brauzerda `https://<loyihangiz>.vercel.app/l/<ADMIN_TOKEN>` manzilini oching. Admin panel ochiladi.
2. **Holat** bo‘limida Redis, Blob va Telegram “sozlangan” deb ko‘rinishini tekshiring.
3. **Telegram bot → Webhookni ulash** tugmasini bosing. Holat “✓ ulangan” bo‘lishi kerak.
4. **Admin nusxasi → Telegram’ga ulash** tugmasini bosing va ochilgan botda **Start** ni bosing. Shundan keyin barcha natijalarning nusxasi sizga ham keladi.
5. **Rasmlar → Rasmlarni yuklab olish** tugmasini bosing. Rasmlar bir necha bosqichda avtomatik yuklanadi.

## 7. Foydalanuvchilarni qo‘shing

1. **Foydalanuvchilar** bo‘limida ism va kunlik limitni kiritib, **Qo‘shish** tugmasini bosing.
2. **Nusxalash** tugmasi bilan shaxsiy havolani olib, faqat shu odamga yuboring.

Foydalanuvchi uchun jarayon:
1. Havolani ochadi.
2. **Telegram’ga ulash** tugmasini bosadi va botda **Start** ni bosadi.
3. Testni topshiradi.

Test tugagach, har bir javobining audiosi savoli bilan Telegram’ga keladi.

## Muhim eslatmalar

- **Vercel Hobby tarifi faqat shaxsiy va notijorat foydalanish uchun.** O‘quvchilardan pul olsangiz, Pro tarifga o‘tish kerak.
- **Mikrofon faqat `https` saytda ishlaydi.** Vercel manzili `https` bo‘lgani uchun buning uchun alohida sozlash shart emas.
- **O‘z domeningizni ulasangiz,** admin panelda **Webhookni qayta ulash** tugmasini bosing. Foydalanuvchi havolalari o‘zi yangi domen bilan chiqadi.
- **Havola tarqalib ketsa,** admin panelda **Yangi havola** tugmasini bosing: eski havola darhol ishlamay qoladi.
- **Testni o‘chirsangiz,** uning audio fayllari ham Blob’dan o‘chiriladi.
- **Loyihani yangilash:** kodni GitHub’ga `git push` qilsangiz, Vercel o‘zi qayta deploy qiladi.
