/** Copy introduced by the connected student workspace. Academic names stay unchanged. */
export const studentArabic = new Map<string, string>([
  ['Your learning, one clear next step at a time.', 'تعلّمك، خطوة واضحة في كل مرة.'],
  ['YOUR CURRICULUM', 'منهجك الدراسي'],
  ['Choose your next study activity', 'اختر نشاطك الدراسي التالي'],
  ['Start with your bundles', 'ابدأ بحزمك الدراسية'],
  ['Your courses, weeks, lectures, and learning resources in one place.', 'مقرراتك وأسابيعك ومحاضراتك ومصادرك التعليمية في مكان واحد.'],
  ['Open my curriculum', 'افتح منهجي الدراسي'],
  ['Practice questions', 'تدرّب على الأسئلة'],
  ['Choose a course, lecture, or topic', 'اختر مقررًا أو محاضرة أو موضوعًا'],
  ['Review flashcards', 'راجع البطاقات التعليمية'],
  ['Open your review queue', 'افتح قائمة مراجعتك'],
  ['Your courses', 'مقرراتك الدراسية'],
  ['Curriculum progress, connected to your lectures', 'تقدّمك في المنهج مرتبط بمحاضراتك'],
  ['Course progress appears here after you begin studying. Open My Bundles to explore your curriculum.', 'سيظهر تقدّمك في المقررات هنا بعد بدء الدراسة. افتح حزمي الدراسية لاستكشاف منهجك.'],
  ['No activity recorded in the last seven days. Complete a lecture, answer questions, or review flashcards to begin.', 'لا يوجد نشاط مسجّل خلال الأيام السبعة الماضية. أكمل محاضرة أو أجب عن الأسئلة أو راجع البطاقات لتبدأ.'],
  ['Learning milestones', 'مراحل التعلّم'],
  ['PRACTICE WORKSPACE', 'مساحة التدريب'],
  ['Choose what to practise, then study in Tutor mode or test yourself with a timer.', 'اختر ما تريد التدرب عليه، ثم تعلّم في وضع الشرح أو اختبر نفسك بوقت محدد.'],
  ['1 · Choose your scope', '١ · اختر محتوى التدريب'],
  ['2 · Set up your practice', '٢ · اضبط تدريبك'],
  ['Your personal review list. Revisit flagged and hard questions, understand the reasoning, and return to study. Answers are available after the attempt closes while you retain access.', 'قائمة مراجعتك الشخصية. عُد إلى الأسئلة المحددة والصعبة وافهم أسباب الإجابات. تتاح الإجابات بعد إغلاق المحاولة مع استمرار وصولك للمحتوى.'],
  ['This bundle is not available in your study guides.', 'هذه الحزمة غير متاحة في أدلة مذاكرتك.'],
  ['Saved questions', 'الأسئلة المحفوظة'],
]);

export function studentArabicPattern(text: string): string | null {
  const progress = text.match(/^(\d+) of (\d+) lectures completed\. Open your curriculum to choose the next lecture\.$/);
  if (progress) return `أكملت ${progress[1]} من ${progress[2]} محاضرات. افتح منهجك لاختيار المحاضرة التالية.`;
  const due = text.match(/^(\d+) cards due for review$/);
  if (due) return `${due[1]} بطاقات مستحقة للمراجعة`;
  const scope = text.match(/^(\d+) weeks? · (\d+) lectures?$/);
  if (scope) return `${scope[1]} أسابيع · ${scope[2]} محاضرات`;
  return null;
}
