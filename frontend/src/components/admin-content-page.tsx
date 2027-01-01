"use client";

import { useState } from "react";
import { useAuth } from "./auth-provider";
import { AdminError, useAdminData, useAdminText } from "./admin-ui";
import { PageSkeleton } from "./async-state";
import { ProductShell } from "./product-shell";
import { useUx } from "./ux-provider";

type Suspect = {
  question_id: string; question_text: string; answered: number; chosen: number;
  popular_option: string; marked_correct: string | null; lecture: string; course: string; reported_at: string | null;
};
type Content = {
  suspect_answers: Suspect[];
  empty_lectures: Array<{ id: string; title: string; week_number: number; week_name?: string | null; course: string }>;
  most_studied: Array<{ id: string; title: string; course: string; students: number }>;
};
const FIRST_LECTURES = 5;

export function AdminContentPage() {
  const { t, number, date, count } = useAdminText();
  const { request } = useAuth();
  const { notify } = useUx();
  const { data, error, reload } = useAdminData<Content>("/admin/insights/content");
  const [busy, setBusy] = useState("");
  const [allLectures, setAllLectures] = useState(false);
  async function tellDoctor(item: Suspect) {
    setBusy(item.question_id);
    try {
      await request(`/admin/insights/questions/${item.question_id}/tell-doctor`, { method: "POST" });
      notify({ title: t("The doctor was told", "الدكتور اتبلغ"), description: t("They have the question and a link to it.", "وصله السؤال ولينك ليه."), tone: "success" });
      reload();
    } catch (cause) {
      notify({ title: t("Could not tell the doctor", "ماعرفناش نبلغ الدكتور"), description: cause instanceof Error ? cause.message : undefined, tone: "error" });
    } finally { setBusy(""); }
  }
  const ready = data?.suspect_answers ? data : null;
  const lectures = ready ? (allLectures ? ready.empty_lectures : ready.empty_lectures.slice(0, FIRST_LECTURES)) : [];
  const nothing = ready && !ready.suspect_answers.length && !ready.empty_lectures.length && !ready.most_studied.length;
  const peak = Math.max(1, ...(ready?.most_studied.map((item) => item.students) || []));
  return <ProductShell><main className="pp-page adm-page">
    <h1>{t("Content", "المحتوى")}</h1>
    {error && !ready ? <AdminError message={error} onRetry={reload} /> : !ready ? <PageSkeleton variant="list" label={t("Loading", "بيحمّل")} /> : nothing ? <section className="adm-card"><h2>{t("Nothing to show yet", "لسه مفيش حاجة تتعرض")}</h2><p>{t("Once students start practising, this page shows what they study and what needs fixing.", "أول ما الطلبة يبدأوا يحلوا، هتشوف هنا بيذاكروا إيه وإيه اللي محتاج يتصلح.")}</p></section> : <div className="adm-columns">
      <div>
        {ready.suspect_answers.length > 0 && <section className="adm-card">
          <h2>{t("Answers worth checking", "إجابات محتاجة مراجعة")}</h2>
          <p>{t("Most students chose the same wrong option, so the key itself may be wrong.", "أغلب الطلبة اختاروا نفس الإجابة الغلط، فممكن المفتاح نفسه يكون غلط.")}</p>
          <ul className="adm-rows adm-suspects">{ready.suspect_answers.map((item) => <li key={item.question_id}>
            <div><b dir="auto">{item.question_text}</b>
              <p>{t(`${number(item.chosen)} of ${number(item.answered)} chose “${item.popular_option}”.`, `${number(item.chosen)} من ${number(item.answered)} اختاروا «${item.popular_option}».`)} {item.marked_correct ? t(`The key says “${item.marked_correct}”.`, `المفتاح بيقول «${item.marked_correct}».`) : t("The key has no correct answer.", "المفتاح مافيهوش إجابة صح.")}</p>
              <p>{item.lecture}, {item.course}</p></div>
            {item.reported_at ? <span className="adm-note">{t("Doctor told", "الدكتور اتبلغ")} {date(item.reported_at)}</span> : <button type="button" className="adm-button" disabled={busy === item.question_id} onClick={() => void tellDoctor(item)}>{t("Tell the doctor", "بلّغ الدكتور")}</button>}
          </li>)}</ul>
        </section>}
        {ready.most_studied.length > 0 && <section className="adm-section">
          <h2>{t("Most studied in the last 30 days", "أكتر محاضرات اتذاكرت في آخر ٣٠ يوم")}</h2>
          <p>{t("Students who practised each lecture", "عدد الطلبة اللي حلّوا على كل محاضرة")}</p>
          <ol className="adm-bars">{ready.most_studied.map((item) => <li key={item.id}><span><span dir="auto">{item.title}</span> <small>{item.course}</small></span><b>{number(item.students)}</b><i aria-hidden="true" style={{ width: `${(item.students / peak) * 100}%` }} /></li>)}</ol>
        </section>}
      </div>
      <div>{ready.empty_lectures.length > 0 && <section className="adm-section">
        <h2>{count(ready.empty_lectures.length, "lecture has no questions", "lectures have no questions", "محاضرة من غير أسئلة|محاضرات من غير أسئلة")}</h2>
        <p>{t("Students can open them, but there is nothing to practise.", "الطلبة يقدروا يفتحوها، بس مفيش حاجة يحلوها.")}</p>
        <ul className="adm-rows">{lectures.map((item) => <li key={item.id}><div><b dir="auto">{item.title}</b><p>{item.week_name ? t(`${item.course}, ${item.week_name}`, `${item.course}، ${item.week_name}`) : t(`${item.course}, week ${item.week_number}`, `${item.course}، أسبوع ${number(item.week_number)}`)}</p></div></li>)}</ul>
        {ready.empty_lectures.length > FIRST_LECTURES && <button type="button" className="adm-text-button" aria-expanded={allLectures} onClick={() => setAllLectures((value) => !value)}>{allLectures ? t("Show fewer", "اعرض أقل") : t(`See all ${ready.empty_lectures.length}`, `شوف الـ${number(ready.empty_lectures.length)} كلهم`)}</button>}
      </section>}</div>
    </div>}
  </main></ProductShell>;
}
