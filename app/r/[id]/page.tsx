import Denied from "@/components/Denied";
import ResultView from "@/components/ResultView";
import { getViewer } from "@/lib/auth";
import { canSee, getExam } from "@/lib/exams";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer();
  if (!v) return <Denied />;
  const { id } = await params;
  const e = await getExam(id);
  if (!e || !canSee(v, e) || e.status !== "submitted") {
    return (
      <div className="wrap" style={{ maxWidth: 560, marginTop: "12vh" }}>
        <div className="card stack">
          <h2>Natija topilmadi</h2>
          <p className="muted">Bu test mavjud emas yoki sizga tegishli emas.</p>
          <a className="btn" href="/">Bosh sahifa</a>
        </div>
      </div>
    );
  }
  return <ResultView initial={e} admin={v.admin} telegramOn={telegramEnabled()} />;
}
