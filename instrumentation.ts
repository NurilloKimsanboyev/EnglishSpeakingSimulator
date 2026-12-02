// Runs once when the server starts. On your own computer it prints the admin link to the console.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  try {
    const { adminToken } = await import("./lib/auth");
    const t = await adminToken();
    const port = process.env.PORT || "3000";
    if (t) console.log(`\n  Admin havolasi (hech kimga bermang): http://localhost:${port}/l/${t}\n`);
    else console.log("\n  ADMIN_TOKEN ko‘rsatilmagan — admin panelga kirib bo‘lmaydi.\n");
    console.log(process.env.TELEGRAM_BOT_TOKEN ? "  Telegram bot: token topildi." : "  Telegram bot: TELEGRAM_BOT_TOKEN topilmadi.");
    // Common mistake: settings written into .env.example, which Next.js never reads.
    const { readFileSync, existsSync } = await import("fs");
    if (!process.env.TELEGRAM_BOT_TOKEN && existsSync(".env.example") && /^TELEGRAM_BOT_TOKEN=\S+/m.test(readFileSync(".env.example", "utf8"))) {
      console.log("  ⚠️  Token .env.example fayliga yozilgan, lekin Next.js uni o‘qimaydi. Sozlamalarni .env.local fayliga yozing va serverni qayta ishga tushiring.");
    }
    console.log("");
  } catch (e) {
    console.error("Admin havolasini chiqarib bo‘lmadi:", e);
  }
}
