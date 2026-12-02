import ExamApp from "@/components/ExamApp";
import Denied from "@/components/Denied";
import { getViewer } from "@/lib/auth";
import { bankWithImages } from "@/lib/bank";
import { config, storage } from "@/lib/config";
import { listExams, todayInfo } from "@/lib/exams";
import { aiProvider } from "@/lib/ai";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const v = await getViewer();
  if (!v) return <Denied expired={(await searchParams).denied === "1"} />;
  const [bank, today, past] = await Promise.all([bankWithImages(), todayInfo(v), listExams(v, 20)]);
  return (
    <ExamApp
      viewer={{ name: v.name, admin: v.admin }}
      bank={bank}
      uploadMode={storage.files}
      today={today}
      pastExams={past}
      aiConnected={!!aiProvider(config.aiProvider)}
    />
  );
}
