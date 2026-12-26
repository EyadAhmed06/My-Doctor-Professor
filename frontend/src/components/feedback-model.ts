export const feedbackKinds = {
  BUG: "Something isn't working",
  IDEA: "A new idea",
  IMPROVEMENT: "Improve something",
  CONTENT: "A content issue",
  OTHER: "Something else",
} as const;
export const feedbackAreas = {
  GENERAL: "General",
  HOME_AUTH: "Home & sign in",
  COURSES: "Courses & bundles",
  PRACTICE: "Practice questions",
  EXAMS: "Exams & sessions",
  FLASHCARDS: "Flashcards",
  STUDY_PLAN: "Study plan",
  UI_UX: "UI, accessibility & usability",
  PERFORMANCE: "Speed & performance",
  OTHER: "Other / technical",
} as const;
export const feedbackStatuses = {
  OPEN: "Received",
  IN_REVIEW: "Under review",
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  NEEDS_INFO: "Waiting for you",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
} as const;
export type FeedbackKind = keyof typeof feedbackKinds;
export type FeedbackArea = keyof typeof feedbackAreas;
export type FeedbackStatus = keyof typeof feedbackStatuses;
export type FeedbackFile = {
  id: string;
  filename: string;
  mime_type: string;
  size: number;
  uploaded_by: string | null;
};
export type FeedbackMessage = {
  id: string;
  author_id: string | null;
  author_name: string | null;
  author_role: string;
  kind: "COMMENT" | "STATUS" | "EDIT";
  body: string;
  version: number;
  previous_status: FeedbackStatus | null;
  new_status: FeedbackStatus | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  attachments: FeedbackFile[];
};
export type FeedbackSummary = {
  id: string;
  title: string;
  channel: FeedbackChannel;
  category: SupportCategory | null;
  impact: SupportImpact | null;
  assigned_to: string | null;
  kind: FeedbackKind;
  area: FeedbackArea;
  status: FeedbackStatus;
  version: number;
  created_at: string;
  updated_at: string;
  preview: string;
  owner_name: string;
  unread: boolean;
  reply_count: number;
  attachment_count: number;
};
export type FeedbackTicket = FeedbackSummary & {
  owner_id: string | null;
  reference: string | null;
  resolution_confirmed_at: string | null;
  owner_email: string;
  description: string;
  steps: string | null;
  expected: string | null;
  source_path: string | null;
  context: {
    user_agent?: string;
    viewport_width?: number;
    viewport_height?: number;
    locale?: string;
  };
  attachments: FeedbackFile[];
  messages: FeedbackMessage[];
  has_more: boolean;
};
export type FeedbackList = {
  data: FeedbackSummary[];
  total: number;
  total_pages: number;
  page: number;
  summary: {
    total: number;
    open: number;
    needs_info: number;
    resolved: number;
  };
};
export const feedbackFileTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "video/mp4",
  "video/webm",
];
export const feedbackFileAccept = ".png,.jpg,.jpeg,.webp,.pdf,.mp4,.webm";
export function safeFeedbackPath(value: string | null) {
  return value &&
    /^\/(?!\/)[^\\?#\s\u0000-\u001F]*$/.test(value) &&
    value.length <= 500
    ? value
    : "";
}

const ar: Record<string, string> = {
  "Something isn't working": "هناك مشكلة",
  "A new idea": "فكرة جديدة",
  "Improve something": "تحسين شيء موجود",
  "A content issue": "مشكلة في المحتوى",
  "Something else": "شيء آخر",
  General: "عام",
  "Home & sign in": "الرئيسية وتسجيل الدخول",
  "Courses & bundles": "المقررات والحزم",
  "Practice questions": "أسئلة التدريب",
  "Exams & sessions": "الاختبارات والجلسات",
  Flashcards: "البطاقات التعليمية",
  "Study plan": "خطة المذاكرة",
  "UI, accessibility & usability": "التصميم وسهولة الاستخدام وإمكانية الوصول",
  "Speed & performance": "السرعة والأداء",
  "Other / technical": "أخرى / تقنية",
  Received: "تم الاستلام",
  "Under review": "قيد المراجعة",
  Planned: "مخطط لها",
  "In progress": "قيد التنفيذ",
  "Waiting for you": "بانتظار ردك",
  Resolved: "تم الحل",
  Closed: "مغلق",
  "Your voice, a better study space.": "بملاحظاتك، نجعل المذاكرة أفضل.",
  Messages: "الرسائل",
  "Help requests": "طلبات المساعدة",
  "Ideas and feedback": "الأفكار والملاحظات",
  "Everyone has an answer": "تم الرد على الجميع",
  "Share an issue, request or idea. Follow the conversation here.":
    "شارك مشكلة أو طلباً أو فكرة وتابع الردود هنا.",
  "Review private student feedback and keep each conversation moving.":
    "راجع ملاحظات الطلاب الخاصة وتابع كل محادثة.",
  "Private to you and admins": "خاص بك وبالمشرفين",
  "Share feedback": "شارك ملاحظاتك",
  "My requests": "طلباتي",
  "Student requests": "طلبات الطلاب",
  "Open requests": "طلبات مفتوحة",
  "Needs your reply": "بانتظار ردك",
  Completed: "مكتمل",
  "Search requests": "ابحث في الطلبات",
  "All statuses": "كل الحالات",
  "All types": "كل الأنواع",
  Refresh: "تحديث",
  "Load more": "عرض المزيد",
  "No requests yet": "لا توجد طلبات بعد",
  "Nothing matches these filters": "لا توجد نتائج بهذه المرشحات",
  "Your next idea or issue can start here.": "شارك فكرتك أو مشكلتك الأولى هنا.",
  "Choose a request": "اختر طلباً",
  "Read the details, add a reply, and follow its status.":
    "اقرأ التفاصيل وأضف رداً وتابع الحالة.",
  "Back to requests": "العودة للطلبات",
  "New activity": "تحديث جديد",
  Replies: "ردود",
  Attachments: "مرفقات",
  "Request details": "تفاصيل الطلب",
  "Steps to reproduce": "خطوات تكرار المشكلة",
  "Expected result": "النتيجة المتوقعة",
  "Reported from": "الصفحة المرتبطة",
  "Device details": "تفاصيل الجهاز",
  Conversation: "المحادثة",
  "Request received": "تم استلام الطلب",
  "Request details updated": "تم تحديث تفاصيل الطلب",
  "Reply removed": "تم حذف الرد",
  edited: "تم التعديل",
  You: "أنت",
  "Admin team": "فريق الإشراف",
  Student: "الطالب",
  "Load earlier replies": "عرض الردود الأقدم",
  "Write a reply": "اكتب رداً",
  "Add a reply or attach a file.": "أضف رداً أو أرفق ملفاً.",
  "Send reply": "إرسال الرد",
  "Reply and reopen": "الرد وإعادة الفتح",
  "Status after reply": "الحالة بعد الرد",
  "Apply status": "تحديث الحالة",
  "Reopen request": "إعادة فتح الطلب",
  "Close request": "إغلاق الطلب",
  "Delete request": "حذف الطلب",
  "Delete this request and its attachments?": "هل تريد حذف الطلب ومرفقاته؟",
  "This permanently removes the private conversation.":
    "سيتم حذف المحادثة الخاصة نهائياً.",
  Delete: "حذف",
  Cancel: "إلغاء",
  Edit: "تعديل",
  Save: "حفظ",
  "Edit request": "تعديل الطلب",
  "Edit reply": "تعديل الرد",
  "Remove reply": "حذف الرد",
  "Remove this reply?": "هل تريد حذف هذا الرد؟",
  "Its attachments will also be removed.": "سيتم حذف مرفقاته أيضاً.",
  "Remove attachment": "حذف المرفق",
  "Remove this attachment?": "هل تريد حذف هذا المرفق؟",
  "The file will no longer be available in this conversation.":
    "لن يعود الملف متاحاً في هذه المحادثة.",
  "What would you like to share?": "ماذا تود مشاركته؟",
  "Choose the closest match. Anything about the site is welcome.":
    "اختر الأقرب. نرحب بكل ما يخص الموقع.",
  "Give it a clear title": "اختر عنواناً واضحاً",
  "For example: I cannot continue my quiz on my phone":
    "مثال: لا أستطيع متابعة الاختبار على هاتفي",
  "Which part of the site?": "أي جزء من الموقع؟",
  "Tell us what happened or what you would change":
    "صف ما حدث أو ما ترغب في تغييره",
  "A little context helps us understand your request.":
    "تساعدنا التفاصيل على فهم طلبك.",
  "Optional details": "تفاصيل اختيارية",
  "What did you do before the issue appeared?": "ماذا فعلت قبل ظهور المشكلة؟",
  "What did you expect to happen?": "ماذا توقعت أن يحدث؟",
  "Related page (optional)": "الصفحة المرتبطة (اختياري)",
  "Include browser and screen details": "إرفاق تفاصيل المتصفح والشاشة",
  "Helps diagnose layout and device issues. No passwords or answers are collected automatically.":
    "يساعد في تشخيص مشكلات الجهاز والتصميم. لا نجمع كلمات المرور أو الإجابات تلقائياً.",
  "Send feedback": "إرسال الملاحظات",
  "Sending…": "جارٍ الإرسال…",
  "Saving…": "جارٍ الحفظ…",
  "Draft saved on this device": "تم حفظ المسودة على هذا الجهاز",
  "Your draft is kept on this device. Choose attachments again after reloading.":
    "تُحفظ المسودة على هذا الجهاز. أعد اختيار المرفقات بعد تحديث الصفحة.",
  "You will be notified here when the team responds.":
    "ستصلك إشعارات هنا عندما يرد الفريق.",
  "Add screenshots, a file or a short recording":
    "أضف صوراً أو ملفاً أو تسجيلاً قصيراً",
  "Choose files": "اختر الملفات",
  "Drop files here or paste a screenshot into your message.":
    "اسحب الملفات هنا أو الصق لقطة شاشة في رسالتك.",
  "Up to 5 files · 10 MB each · PNG, JPG, WebP, PDF, MP4, WebM":
    "حتى ٥ ملفات · ١٠ ميجابايت للملف · PNG وJPG وWebP وPDF وMP4 وWebM",
  "Attach up to five files, each no larger than 10 MB.":
    "أرفق حتى خمسة ملفات، بحد أقصى ١٠ ميجابايت للملف.",
  "Choose PNG, JPG, WebP, PDF, MP4 or WebM files.":
    "اختر ملفات PNG أوJPG أوWebP أوPDF أوMP4 أوWebM.",
  Remove: "إزالة",
  Download: "تنزيل",
  Preview: "معاينة",
  Close: "إغلاق",
  "Could not load preview": "تعذر تحميل المعاينة",
  "Please try again": "حاول مرة أخرى",
  "Could not load feedback": "تعذر تحميل الملاحظات",
  "Only students can submit feedback here.":
    "يمكن للطلاب فقط إرسال الملاحظات هنا.",
  "This inbox is for system administrators.": "هذا الصندوق مخصص لمشرفي النظام.",
  "Request sent": "تم إرسال الطلب",
  "Reply sent": "تم إرسال الرد",
  "Changes saved": "تم حفظ التغييرات",
  "Use an internal page path, such as /bundles.":
    "استخدم مسار صفحة داخلية مثل /bundles.",
};
export const feedbackText = (locale: string, value: string) =>
  locale === "ar" ? ar[value] || value : value;

export const supportCategories = {
  PAYMENT_ACCESS: "I paid but cannot access my course",
  DEVICE_APPROVAL: "A device approval is still pending",
  PASSWORD_RECOVERY: "Password recovery is not working",
  LOGIN: "I cannot sign in",
  CONTENT_ACCESS: "A course or resource will not open",
  OTHER: "Another problem or request",
} as const;
export const supportImpacts = {
  BLOCKED: "I cannot continue",
  LIMITED: "I can continue with difficulty",
  QUESTION: "I need information or help",
} as const;
export type FeedbackChannel = "FEEDBACK" | "SUPPORT";
export type SupportCategory = keyof typeof supportCategories;
export type SupportImpact = keyof typeof supportImpacts;
Object.assign(ar, {
  "Help & support": "المساعدة والدعم",
  "Feedback & ideas": "الملاحظات والأفكار",
  "Help with what matters now.": "نساعدك فيما يعطلك الآن.",
  "Tell us what is stopping you. Track the reply in your private conversation.":
    "أخبرنا بما يعطلك وتابع الرد في محادثتك الخاصة.",
  "Need help now?": "تحتاج مساعدة الآن؟",
  "Payment, access, devices or sign-in problems belong in support.":
    "مشكلات الدفع والوصول والأجهزة وتسجيل الدخول مكانها الدعم.",
  "New support request": "طلب دعم جديد",
  "What do you need help with?": "بماذا تحتاج المساعدة؟",
  "How does this affect you?": "كيف تؤثر عليك المشكلة؟",
  "I paid but cannot access my course": "دفعت ولا أستطيع الوصول للمقرر",
  "A device approval is still pending": "طلب اعتماد الجهاز ما زال معلقاً",
  "Password recovery is not working": "استعادة كلمة المرور لا تعمل",
  "I cannot sign in": "لا أستطيع تسجيل الدخول",
  "A course or resource will not open": "المقرر أو المورد لا يفتح",
  "Another problem or request": "مشكلة أو طلب آخر",
  "I cannot continue": "لا أستطيع المتابعة",
  "I can continue with difficulty": "أستطيع المتابعة بصعوبة",
  "I need information or help": "أحتاج معلومات أو مساعدة",
  "Reference (optional)": "رقم مرجعي (اختياري)",
  "Course name, transaction reference or device request ID. Never include card details, passwords or verification codes.":
    "اسم المقرر أو مرجع الدفع أو رقم طلب الجهاز. لا ترسل بيانات البطاقة أو كلمات المرور أو رموز التحقق.",
  "Send support request": "إرسال طلب الدعم",
  "Your name": "اسمك",
  "Contact email": "البريد الإلكتروني للتواصل",
  "Contact details are unverified. Staff must verify identity before changing account access.":
    "بيانات التواصل غير مؤكدة. يجب التحقق من الهوية قبل تغيير الوصول للحساب.",
  "Track a request": "تتبع طلباً",
  "Private tracking code": "رمز التتبع الخاص",
  "Open conversation": "فتح المحادثة",
  "Copy tracking code": "نسخ رمز التتبع",
  "Keep this code private. Anyone with it can read and reply to this case. It expires after 90 days.":
    "احتفظ بالرمز سرياً. يمكن لمن يملكه قراءة هذا الطلب والرد عليه. تنتهي صلاحيته بعد ٩٠ يوماً.",
  "Copy this code before leaving. For privacy, this website does not save it. Reopen your case by pasting the code. Replies appear here.":
    "انسخ الرمز قبل المغادرة. حفاظاً على خصوصيتك، لا نحفظه في الموقع. الصقه عند العودة لفتح طلبك ومتابعة الردود.",
  Copied: "تم النسخ",
  "Was the problem solved?": "هل تم حل المشكلة؟",
  "Yes, everything works": "نعم، كل شيء يعمل",
  "I still need help": "ما زلت أحتاج المساعدة",
  Unassigned: "غير مسند",
  "Take ownership": "استلام الطلب",
  "Return to team": "إعادة إلى الفريق",
  "Assigned to you": "مسند إليك",
  "Assigned to a team member": "مسند لأحد أعضاء الفريق",
  "Unverified contact": "بيانات غير مؤكدة",
  "Tracking code is invalid": "رمز التتبع غير صالح",
  "Signed-out support": "الدعم دون تسجيل الدخول",
  "Up to 2 files · 3 MB each": "حتى ملفين · ٣ ميجابايت للملف",
  "For signed-out support, attach up to two files of 3 MB each.":
    "للدعم دون تسجيل الدخول، أرفق حتى ملفين بحد أقصى ٣ ميجابايت للملف.",
  "Leave out passwords, codes and full payment-card details.":
    "لا تكتب كلمات المرور أو رموز التحقق أو بيانات بطاقة الدفع كاملة.",
  "Your feedback helps us choose what to improve. Every request is reviewed; an idea is not a promise to build it.":
    "تساعدنا ملاحظاتك في تحديد التحسينات. نراجع كل طلب، وإرسال الفكرة ليس وعداً بتنفيذها.",
  "Sign in": "تسجيل الدخول",
  "Loading…": "جارٍ التحميل…",
  Support: "الدعم",
  Feedback: "الملاحظات",
  Back: "رجوع",
  "Private conversation": "محادثة خاصة",
  Updated: "آخر تحديث",
  "All requests": "كل الطلبات",
  "Clear draft": "مسح المسودة",
  "Edit details": "تعديل التفاصيل",
  "Request deleted": "تم حذف الطلب",
  "A team member took ownership": "استلم أحد أعضاء الفريق الطلب",
  "Request returned to the team queue": "أعيد الطلب إلى قائمة الفريق",
  Reference: "المرجع",
  "Browser details (optional)": "تفاصيل المتصفح (اختياري)",
  "Current status": "الحالة الحالية",
  "Try again": "حاول مجدداً",
});
