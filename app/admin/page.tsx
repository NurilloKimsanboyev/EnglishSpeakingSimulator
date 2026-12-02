import AdminApp from "@/components/AdminApp";
import Denied from "@/components/Denied";
import { getViewer } from "@/lib/auth";
import { assertProductionReady, config, storage } from "@/lib/config";
import { aiProvider } from "@/lib/ai";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const v = await getViewer();
  if (!v?.admin) return <Denied />;
  const ai = aiProvider(config.aiProvider);
  return (
    <AdminApp
      env={{
        kv: storage.kv,
        files: storage.files,
        onVercel: config.onVercel,
        missing: assertProductionReady(),
        ai: config.aiProvider,
        aiReady: ai ? (ai.notReady() ?? "tayyor") : "ulanmagan",
        telegram: !!config.telegramToken,
      }}
    />
  );
}
