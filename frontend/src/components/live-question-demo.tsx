"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { FiCheck, FiRotateCcw, FiX } from "react-icons/fi";
import { useLocale } from "./locale-provider";

type Text = { en: string; ar: string };
type Sample = { stem: Text; facts: Text[]; trace: boolean; options: Text[]; correct: number; why: Text };

// Sample questions written for the home page; they are not from the question bank.
const samples: Sample[] = [
  {
    stem: {
      en: "A 62-year-old man has had crushing chest pain for one hour. His ECG shows ST elevation in leads II, III and aVF. Which artery is most likely blocked?",
      ar: "رجل عمره 62 عامًا يعاني ألمًا ضاغطًا في الصدر منذ ساعة. يُظهر تخطيط القلب ارتفاع مقطع ST في الاتجاهات II وIII وaVF. ما الشريان الأرجح انسداده؟",
    },
    facts: [{ en: "Lead II", ar: "الاتجاه II" }, { en: "ST elevation", ar: "ارتفاع ST" }],
    trace: true,
    options: [
      { en: "Left anterior descending artery", ar: "الشريان الأمامي النازل الأيسر" },
      { en: "Right coronary artery", ar: "الشريان التاجي الأيمن" },
      { en: "Left circumflex artery", ar: "الشريان المنعطف الأيسر" },
      { en: "Left main coronary artery", ar: "الجذع الرئيسي للشريان التاجي الأيسر" },
    ],
    correct: 1,
    why: {
      en: "Leads II, III and aVF look at the inferior wall of the heart. In most people the right coronary artery supplies that wall, so think of it first.",
      ar: "الاتجاهات II وIII وaVF تنظر إلى الجدار السفلي للقلب. وعند معظم الناس يغذي الشريان التاجي الأيمن هذا الجدار، لذلك فكّر فيه أولًا.",
    },
  },
  {
    stem: {
      en: "A 19-year-old with type 1 diabetes arrives with vomiting, deep rapid breathing and very dry mucous membranes. What is the first step in treatment?",
      ar: "شاب عمره 19 عامًا مصاب بالسكري من النوع الأول، وصل بقيء وتنفس عميق سريع وجفاف شديد في الأغشية المخاطية. ما أول خطوة في العلاج؟",
    },
    facts: [{ en: "Glucose 480 mg/dL", ar: "الجلوكوز 480 mg/dL" }, { en: "pH 7.12", ar: "pH 7.12" }, { en: "Ketones positive", ar: "الكيتونات موجبة" }],
    trace: false,
    options: [
      { en: "Oral glucose-lowering tablets", ar: "أقراص خافضة للسكر بالفم" },
      { en: "Intravenous sodium bicarbonate", ar: "بيكربونات الصوديوم بالوريد" },
      { en: "Long-acting insulin under the skin", ar: "إنسولين طويل المفعول تحت الجلد" },
      { en: "Intravenous isotonic saline", ar: "محلول ملحي متساوي التوتر بالوريد" },
    ],
    correct: 3,
    why: {
      en: "This is diabetic ketoacidosis, and he is severely dehydrated. Fluids come first to restore the circulation; insulin follows once potassium has been checked.",
      ar: "هذا حُماض كيتوني سكري مع جفاف شديد. نبدأ بالسوائل لاستعادة الدورة الدموية، ثم يأتي الإنسولين بعد التأكد من مستوى البوتاسيوم.",
    },
  },
];

const AUTO_ANSWER_MS = 4500;

export function LiveQuestionDemo() {
  const { locale } = useLocale();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  // The first question answers itself unless the visitor gets there first.
  const [shown, setShown] = useState(false);
  const sample = samples[step];
  const answered = picked !== null;
  const right = picked === sample.correct;

  useEffect(() => {
    const element = root.current;
    if (!element || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      observer.disconnect();
    }, { threshold: .45 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!seen || step !== 0 || answered || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => { setShown(true); setPicked(samples[0].correct); }, AUTO_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [answered, seen, step]);

  const go = useCallback((next: number) => { setPicked(null); setShown(false); setStep(next); }, []);

  return <section className={`public-section live-question ${seen ? "is-seen" : ""}`} ref={root} data-no-auto-translate aria-labelledby="live-question-title">
    <div className="live-question-copy">
      <span className="section-kicker">{t("SEE IT WORK", "شاهد كيف يعمل")}</span>
      <h2 id="live-question-title">{t("Every question teaches you why.", "كل سؤال يعلّمك السبب.")}</h2>
      <p>{t("Pick an answer and the explanation follows, step by step. This is what practice feels like inside.", "اختر إجابة، ويأتيك الشرح خطوة بخطوة. هكذا يكون التدريب داخل المنصة.")}</p>
      <ol aria-label={t("Sample questions", "أسئلة تجريبية")}>
        {samples.map((_, index) => <li key={index}><button type="button" aria-pressed={step === index} onClick={() => go(index)}>{index === 0 ? t("Watch one", "شاهد سؤالًا") : t("Your turn", "دورك الآن")}</button></li>)}
      </ol>
    </div>
    <div className={`live-question-card ${answered ? (right ? "is-right" : "is-wrong") : ""}`} key={step}>
      <div className="live-question-facts">
        {sample.trace && <svg viewBox="0 0 320 60" aria-hidden="true" preserveAspectRatio="none"><path pathLength="1" d="M0 42h14q5-8 10 0h7l3 4 5-38 5 42 3-24q14-12 24 0 7 16 14 16h15q5-8 10 0h7l3 4 5-38 5 42 3-24q14-12 24 0 7 16 14 16h15q5-8 10 0h7l3 4 5-38 5 42 3-24q14-12 24 0 7 16 14 16h27" /></svg>}
        {sample.facts.map((fact) => <span key={fact.en}>{fact[locale]}</span>)}
      </div>
      <p className="live-question-stem" id="live-question-stem">{sample.stem[locale]}</p>
      <div className="live-question-options" role="group" aria-labelledby="live-question-stem">
        {sample.options.map((option, index) => {
          const state = !answered ? "" : index === sample.correct ? "answer-correct" : index === picked ? "answer-incorrect" : "is-quiet";
          return <button type="button" key={option.en} className={state} disabled={answered} onClick={() => setPicked(index)}>
            <b>{String.fromCharCode(65 + index)}</b><span>{option[locale]}</span>
            {state === "answer-correct" && <FiCheck aria-label={t("Correct answer", "الإجابة الصحيحة")} />}
            {state === "answer-incorrect" && <FiX aria-label={t("Your answer", "إجابتك")} />}
          </button>;
        })}
      </div>
      <div className="live-question-why" aria-live="polite">
        {answered && <>
          <strong>{shown ? t("The answer", "الإجابة") : right ? t("Correct", "إجابة صحيحة") : t("Not quite", "ليست الإجابة")}</strong>
          <p>{sample.why[locale].split(" ").map((word, index) => <span key={index} style={{ "--word": index } as CSSProperties}>{word} </span>)}</p>
          {step === 0
            ? <button type="button" onClick={() => go(1)}>{t("Try one yourself", "جرّب سؤالًا بنفسك")}</button>
            : <button type="button" onClick={() => go(1)}><FiRotateCcw aria-hidden="true" /> {t("Answer again", "أجب مرة أخرى")}</button>}
        </>}
      </div>
    </div>
  </section>;
}
