"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";

export type LectureStatus = "PROCESSING" | "READY" | "FAILED";
export type LectureRow = {
  id: string;
  title: string;
  status: LectureStatus;
  failure: string | null;
  created_at: string;
  slide_count: number;
  card_count: number;
};
export type LectureList = { data: LectureRow[]; daily_limit: number; left_today: number };
export type DoctorWords = { id: number; time: string | null; text: string };
export type LectureCard = { front: string; back: string; slides: number[]; check: boolean };
export type LectureAnswer = { found: boolean; text: string; slides: number[]; words: number[]; check: boolean };
export type LectureQuestion = { id: string; question: string; answer: LectureAnswer };
export type Lecture = {
  id: string;
  title: string;
  status: LectureStatus;
  failure: string | null;
  can_retry: boolean;
  pages: { page: number; text: string }[] | null;
  words: DoctorWords[];
  notes: {
    sections: { title: string; points: { text: string; slides: number[]; check: boolean }[]; words: number[] }[];
    cards: LectureCard[];
    unused_slides: number[];
    picture_slides: number[];
  } | null;
  questions: LectureQuestion[];
};
export type HelperAccess = "OFF" | "ADMIN" | "STAFF" | "STUDENTS";
export type HelperSettings = {
  access: HelperAccess;
  daily_lectures: number;
  monthly_budget_usd: number;
  configured: boolean;
  month: { spent_usd: number; lectures: number; questions: number };
};

export const MAX_LECTURE_BYTES = 30 * 1024 * 1024;

const arabic: Record<string, string> = {
  "Lecture helper": "مساعد المحاضرات",
  "My lecture helper": "مساعد محاضراتي",
  "Add your slides. Get notes, flashcards and a clear explanation.": "ضع شرائح محاضرتك، وستحصل على ملاحظات وبطاقات وشرح واضح.",
  "Free for every student": "مجاني لكل طالب",
  "Lecture slides": "شرائح المحاضرة",
  "Choose your lecture": "اختر محاضرتك",
  "PDF, up to 30 MB": "ملف PDF حتى 30 ميجابايت",
  "Tap to choose another file": "اضغط لاختيار ملف آخر",
  "Name": "الاسم",
  "Add the doctor’s words": "أضف كلام الدكتور",
  "Optional": "اختياري",
  "Paste what the doctor said. Times such as 12:05 are kept.": "الصق ما قاله الدكتور. الأوقات مثل 12:05 تبقى كما هي.",
  "Make my notes": "اعمل ملاحظاتي",
  "Uploading…": "جارٍ الرفع…",
  "Only you can see your lectures. The slides’ text is sent to an AI service to write the notes; the PDF itself is not kept.": "لا يرى محاضراتك أحد غيرك. يُرسل نص الشرائح إلى خدمة ذكاء اصطناعي لكتابة الملاحظات، ولا نحتفظ بملف PDF نفسه.",
  "Choose the lecture as a PDF file.": "اختر المحاضرة كملف PDF.",
  "This file is larger than 30 MB.": "هذا الملف أكبر من 30 ميجابايت.",
  "The doctor’s words are too long. Paste one lecture only.": "كلام الدكتور طويل جدًا. الصق محاضرة واحدة فقط.",
  "{n} left today": "متبقٍ اليوم: {n}",
  "Your lectures": "محاضراتك",
  "No lectures yet. Your first one will appear here.": "لا توجد محاضرات بعد. ستظهر محاضرتك الأولى هنا.",
  "{n} slides · {m} cards": "الشرائح: {n} · البطاقات: {m}",
  "Being prepared…": "قيد التجهيز…",
  "Could not be made": "تعذر تجهيزها",
  "Your lecture · only you can see it": "محاضرتك · لا يراها غيرك",
  "All lectures": "كل المحاضرات",
  "Delete lecture": "حذف المحاضرة",
  "Delete this lecture?": "حذف هذه المحاضرة؟",
  "Its notes, cards and questions will be removed for good.": "ستُحذف ملاحظاتها وبطاقاتها وأسئلتها نهائيًا.",
  "Delete": "حذف",
  "Keep it": "إبقاؤها",
  "Reading your slides and writing your notes": "نقرأ شرائحك ونكتب ملاحظاتك",
  "This can take a few minutes. You can leave this page and come back.": "قد يستغرق هذا بضع دقائق. يمكنك مغادرة الصفحة والعودة لاحقًا.",
  "Try again": "حاول مرة أخرى",
  "Notes": "الملاحظات",
  "Flashcards": "البطاقات",
  "Ask": "اسأل",
  "Slide {n}": "شريحة {n}",
  "The doctor said": "قال الدكتور",
  "Doctor": "الدكتور",
  "Explain “{title}” to me simply.": "اشرح لي “{title}” ببساطة.",
  "Explain this to me": "اشرح لي هذا",
  "Check this number on the slide": "راجع هذا الرقم في الشريحة",
  "Made by AI from your lecture. Check it against your slides.": "كتبه الذكاء الاصطناعي من محاضرتك. راجعه على شرائحك.",
  "Not in the notes: slides {n}": "غير موجودة في الملاحظات: الشرائح {n}",
  "Pictures only, look at the original: slides {n}": "صور فقط، ارجع إلى الأصل: الشرائح {n}",
  "Card {n} of {m}": "البطاقة {n} من {m}",
  "Tap to turn": "اضغط للقلب",
  "Again": "مرة أخرى",
  "I knew it": "عرفتها",
  "You knew every card.": "عرفت كل البطاقات.",
  "Start over": "ابدأ من جديد",
  "Ask about this lecture": "اسأل عن هذه المحاضرة",
  "Send": "إرسال",
  "Thinking…": "يفكر…",
  "Answers come from this lecture only.": "الإجابات من هذه المحاضرة فقط.",
  "This is not in your lecture, so I will not guess.": "هذا غير موجود في محاضرتك، لذلك لن أخمّن.",
  "The lecture helper is not open yet": "مساعد المحاضرات غير متاح بعد",
  "It is still being tried out. It will appear in your menu when it opens.": "ما زال تحت التجربة، وسيظهر في قائمتك عندما يُفتح.",
  "The lecture helper could not load": "تعذر تحميل مساعد المحاضرات",
  "This PDF could not be opened. Save it again without a password, then upload it.": "تعذر فتح ملف PDF. احفظه مرة أخرى بدون كلمة مرور ثم ارفعه.",
  "This PDF has almost no readable text, so there is nothing to write notes from.": "لا يحتوي ملف PDF على نص مقروء تقريبًا، فلا يوجد ما نكتب منه ملاحظات.",
  "This file is too long. Upload one lecture at a time.": "هذا الملف طويل جدًا. ارفع محاضرة واحدة في كل مرة.",
  "The notes could not be made this time. This did not use up your daily share.": "تعذر عمل الملاحظات هذه المرة. لم يُحسب ذلك من نصيبك اليومي.",
};

export function helperText(locale: string, value: string, values: Record<string, string | number> = {}) {
  const template = (locale === "ar" && arabic[value]) || value;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

export function failureText(reason: string | null) {
  if (reason === "UNREADABLE") return "This PDF could not be opened. Save it again without a password, then upload it.";
  if (reason === "NO_TEXT") return "This PDF has almost no readable text, so there is nothing to write notes from.";
  if (reason === "TOO_LONG") return "This file is too long. Upload one lecture at a time.";
  return "The notes could not be made this time. This did not use up your daily share.";
}

// Every page of the workspace shows the menu, so ask once per signed-in person.
const known = new Map<string, Promise<boolean>>();

export function useLectureHelperOpen() {
  const { user, request } = useAuth();
  const [open, setOpen] = useState(false);
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    let answer = known.get(id);
    if (!answer) {
      answer = request<{ enabled?: boolean }>("/lecture-helper/access")
        .then(value => value?.enabled === true)
        .catch(() => { known.delete(id); return false; });
      known.set(id, answer);
    }
    void answer.then(value => { if (active) setOpen(value); });
    return () => { active = false; };
  }, [id, request]);
  return open;
}
