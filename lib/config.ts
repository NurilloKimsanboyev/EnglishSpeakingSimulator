// Server-side settings, read from environment variables (.env.local locally, Project Settings on Vercel).
import "server-only";

const env = (name: string, fallback = "") => (process.env[name] ?? fallback).trim();

export const config = {
  // Admin's secret. Personal admin link: https://<site>/l/<ADMIN_TOKEN>
  adminToken: env("ADMIN_TOKEN"),

  // Upstash Redis (Vercel Marketplace → Upstash adds KV_REST_API_* automatically)
  redisUrl: env("KV_REST_API_URL") || env("UPSTASH_REDIS_REST_URL"),
  redisToken: env("KV_REST_API_TOKEN") || env("UPSTASH_REDIS_REST_TOKEN"),

  // Vercel Blob (Storage → Blob adds this automatically)
  blobToken: env("BLOB_READ_WRITE_TOKEN"),

  // Telegram
  telegramToken: env("TELEGRAM_BOT_TOKEN"),
  telegramSecret: env("TELEGRAM_WEBHOOK_SECRET"),
  telegramApiBase: env("TELEGRAM_API_BASE", "https://api.telegram.org"),

  // Public address used in links when the request host is not reliable
  publicUrl: env("PUBLIC_URL").replace(/\/$/, ""),

  defaultDailyLimit: Number(env("DEFAULT_DAILY_LIMIT", "3")) || 0,
  timeZone: env("APP_TIMEZONE", "Asia/Tashkent"),

  // AI scoring slot: none | mock | gemini | anthropic (see lib/ai)
  aiProvider: env("AI_PROVIDER", "none").toLowerCase(),

  onVercel: !!process.env.VERCEL,
};

/** Local mode = no cloud storage configured: data goes to ./.data (development only). */
export const storage = {
  get kv(): "redis" | "local" {
    return config.redisUrl && config.redisToken ? "redis" : "local";
  },
  get files(): "blob" | "local" {
    return config.blobToken ? "blob" : "local";
  },
};

export function assertProductionReady(): string[] {
  const missing: string[] = [];
  if (!config.adminToken) missing.push("ADMIN_TOKEN");
  if (config.onVercel) {
    if (storage.kv === "local") missing.push("KV_REST_API_URL / KV_REST_API_TOKEN (Upstash Redis)");
    if (storage.files === "local") missing.push("BLOB_READ_WRITE_TOKEN (Vercel Blob)");
  }
  return missing;
}
