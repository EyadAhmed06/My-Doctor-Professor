"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./auth-provider";

export type LibraryVideo = { id: string; youtube_id: string; title: string; channel: string | null };
export type LibraryLectureRow = { id: string; title: string; lecture_number: number; week_number: number; week_title: string | null; video_count: number };
export type LibraryCourse = { id: string; name: string; lectures: LibraryLectureRow[] };
export type LibraryList = { can_edit: boolean; courses: LibraryCourse[] };
export type LibraryLecture = Omit<LibraryLectureRow, "video_count"> & { course_name: string; can_edit: boolean; videos: LibraryVideo[] };

const arabic: Record<string, string> = {
  "Library": "المكتبة",
  "Free for every student": "مجاني لكل الطلاب",
  "Good YouTube videos for every lecture, in one place.": "فيديوهات يوتيوب المفيدة لكل محاضرة في مكان واحد.",
  "Search lectures": "ابحث في المحاضرات",
  "Only lectures without videos": "المحاضرات التي بلا فيديوهات فقط",
  "Loading the library": "جارٍ تحميل المكتبة",
  "No videos yet": "لا توجد فيديوهات بعد",
  "Videos will appear here as they are added.": "ستظهر الفيديوهات هنا عند إضافتها.",
  "There are no lectures you can add videos to yet.": "لا توجد محاضرات يمكنك إضافة فيديوهات إليها بعد.",
  "No lecture matches this search.": "لا توجد محاضرة تطابق هذا البحث.",
  "1 lecture": "محاضرة واحدة",
  "{n} lectures": "عدد المحاضرات: {n}",
  "1 video": "فيديو واحد",
  "{n} videos": "عدد الفيديوهات: {n}",
  "Week {n}": "الأسبوع {n}",
  "All lectures": "كل المحاضرات",
  "The library could not load": "تعذر تحميل المكتبة",
  "Something went wrong. Try again.": "حدث خطأ. حاول مرة أخرى.",
  "Play {title}": "تشغيل {title}",
  "Open on YouTube": "افتح على يوتيوب",
  "Videos on YouTube belong to their channels.": "الفيديوهات على يوتيوب ملك لقنواتها.",
  "Add a video": "أضف فيديو",
  "YouTube link": "رابط يوتيوب",
  "Title, only if YouTube does not answer": "العنوان، فقط إذا لم يستجب يوتيوب",
  "Add": "أضف",
  "Adding…": "جارٍ الإضافة…",
  "Find videos on YouTube": "ابحث عن فيديوهات على يوتيوب",
  "Remove {title}": "إزالة {title}",
  "Remove this video?": "إزالة هذا الفيديو؟",
  "Students will no longer see it on this lecture.": "لن يراه الطلاب في هذه المحاضرة بعد الآن.",
  "Remove": "إزالة",
  "Videos for this lecture": "فيديوهات لهذه المحاضرة",
  "Paste the link of one YouTube video": "ألصق رابط فيديو واحد من يوتيوب",
  "This video was not found on YouTube": "لم نجد هذا الفيديو على يوتيوب",
  "This video is private, or its owner does not allow it on other sites": "هذا الفيديو خاص، أو لا يسمح صاحبه بعرضه في مواقع أخرى",
  "YouTube did not answer. Write the title yourself and try again": "لم يستجب يوتيوب. اكتب العنوان بنفسك وحاول مرة أخرى",
  "This video is already on this lecture": "هذا الفيديو مضاف بالفعل لهذه المحاضرة",
};

export function libraryText(locale: string, value: string, values: Record<string, string | number> = {}) {
  const template = (locale === "ar" && arabic[value]) || value;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

// Every page of the workspace shows the menu, so ask once per signed-in person.
const known = new Map<string, Promise<boolean>>();

export function useLibraryOpen() {
  const { user, request } = useAuth();
  const [open, setOpen] = useState(false);
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    let active = true;
    let answer = known.get(id);
    if (!answer) {
      answer = request<{ enabled?: boolean }>("/library/access")
        .then(value => value?.enabled === true)
        .catch(() => { known.delete(id); return false; });
      known.set(id, answer);
    }
    void answer.then(value => { if (active) setOpen(value); });
    return () => { active = false; };
  }, [id, request]);
  return open;
}
