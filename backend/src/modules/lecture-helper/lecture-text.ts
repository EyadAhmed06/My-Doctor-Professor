/** Pure text rules for the lecture helper: what goes in, and what may come out. */
export type LecturePage = { page: number; text: string };
export type DoctorWords = { id: number; time: string | null; text: string };
export type LecturePoint = { text: string; slides: number[]; check: boolean };
export type LectureSection = {
  title: string;
  points: LecturePoint[];
  words: number[];
};
export type LectureCard = {
  front: string;
  back: string;
  slides: number[];
  check: boolean;
};
export type LectureNotes = {
  sections: LectureSection[];
  cards: LectureCard[];
  /** Slides with text that no note or card points to. */
  unused_slides: number[];
  /** Slides without readable text, usually pictures. */
  picture_slides: number[];
};
export type LectureAnswer = {
  found: boolean;
  text: string;
  slides: number[];
  words: number[];
  check: boolean;
};

const WORDS_PER_PART = 45;
const TIME = /^\s*[[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})(?:[.,]\d+)?[\])]?/;
const TIME_RANGE_END =
  /^\s*(?:-->|-|–|—)\s*[[(]?(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d+)?[\])]?/;

/**
 * Cut the doctor's words into short numbered parts. The model may only point
 * at a part by number, so what the student reads is always the original text.
 */
export function splitDoctorWords(value: string | undefined): DoctorWords[] {
  const parts: DoctorWords[] = [];
  let time: string | null = null;
  let current: string[] = [];
  const flush = () => {
    if (current.length)
      parts.push({ id: parts.length + 1, time, text: current.join(' ') });
    current = [];
  };
  for (const raw of (value ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    let line = raw.trim();
    if (!line || line === 'WEBVTT') continue;
    // Subtitle files put a bare counter above each time line.
    if (/^\d+$/.test(line)) continue;
    const stamp = line.match(TIME);
    if (stamp) {
      flush();
      time = stamp[1].replace(/^00:(?=\d{1,2}:)/, '');
      line = line
        .slice(stamp[0].length)
        .replace(TIME_RANGE_END, '')
        .replace(/^\s*[-–—:]?\s*/, '');
    }
    for (const word of line.split(/\s+/).filter(Boolean)) {
      current.push(word);
      if (
        current.length >= WORDS_PER_PART ||
        (current.length >= 14 && /[.!?؟。]$/.test(word))
      )
        flush();
    }
  }
  flush();
  return parts;
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, maximum: number, keepLines = false): string => {
  if (typeof value !== 'string') return '';
  const clean = (
    keepLines
      ? value.replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n')
      : value.replace(/\s+/g, ' ')
  ).trim();
  return clean.length > maximum
    ? `${clean.slice(0, maximum - 1).trimEnd()}…`
    : clean;
};
const known = (value: unknown, allowed: Set<number>): number[] =>
  [...new Set(list(value).map(Number))]
    .filter((item) => allowed.has(item))
    .sort((left, right) => left - right);

const numbersIn = (value: string): Set<string> =>
  new Set(
    (
      value
        .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
        .replace(/(\d),(?=\d{3}\b)/g, '$1')
        .match(/\d+(?:\.\d+)?/g) ?? []
    ).map((item) => String(Number(item))),
  );

/** True when the text states a number that its own sources do not contain. */
export function hasUnsupportedNumber(value: string, sources: string[]) {
  const supported = numbersIn(sources.join(' \n '));
  return [...numbersIn(value)].some((item) => !supported.has(item));
}

const readable = (pages: LecturePage[]) =>
  pages.filter((page) => page.text.trim());

/** Keep only notes and cards that point at real slides of this lecture. */
export function checkNotes(
  raw: unknown,
  pages: LecturePage[],
  words: DoctorWords[],
): LectureNotes {
  const withText = readable(pages);
  const slides = new Set(withText.map((page) => page.page));
  const wordIds = new Set(words.map((part) => part.id));
  const textOf = new Map(pages.map((page) => [page.page, page.text]));
  const unsupported = (value: string, cited: number[]) =>
    hasUnsupportedNumber(
      value,
      cited.map((slide) => textOf.get(slide) ?? ''),
    );
  const shown = new Set<number>();

  const sections = list(object(raw).sections)
    .map((item): LectureSection => {
      const section = object(item);
      const points = list(section.points)
        .map((entry): LecturePoint => {
          const point = object(entry);
          const value = text(point.text, 900);
          const cited = known(point.slides, slides);
          return {
            text: value,
            slides: cited,
            check: unsupported(value, cited),
          };
        })
        .filter((point) => point.text && point.slides.length);
      const quoted = known(section.doctor_words, wordIds)
        .filter((id) => !shown.has(id))
        .slice(0, 4);
      if (points.length) quoted.forEach((id) => shown.add(id));
      return { title: text(section.title, 160), points, words: quoted };
    })
    .filter((section) => section.title && section.points.length)
    .slice(0, 60);
  const cards = list(object(raw).cards)
    .map((item): LectureCard => {
      const card = object(item);
      const front = text(card.front, 400);
      const back = text(card.back, 700);
      const cited = known(card.slides, slides);
      return {
        front,
        back,
        slides: cited,
        check: unsupported(`${front} ${back}`, cited),
      };
    })
    .filter((card) => card.front && card.back && card.slides.length)
    .slice(0, 80);
  if (!sections.length || !cards.length)
    throw new Error('The answer has no notes or cards tied to a slide');

  const used = new Set([
    ...sections.flatMap((section) =>
      section.points.flatMap((point) => point.slides),
    ),
    ...cards.flatMap((card) => card.slides),
  ]);
  return {
    sections,
    cards,
    unused_slides: [...slides].filter((slide) => !used.has(slide)),
    picture_slides: pages
      .filter((page) => !page.text.trim())
      .map((page) => page.page),
  };
}

/** An answer without a real source in this lecture counts as not found. */
export function checkAnswer(
  raw: unknown,
  pages: LecturePage[],
  words: DoctorWords[],
): LectureAnswer {
  const answer = object(raw);
  if (typeof answer.found !== 'boolean') throw new Error('Not an answer');
  const value = text(answer.answer, 3000, true);
  const slides = known(
    answer.slides,
    new Set(readable(pages).map((page) => page.page)),
  );
  const quoted = known(
    answer.doctor_words,
    new Set(words.map((part) => part.id)),
  ).slice(0, 4);
  if (!answer.found || !value || (!slides.length && !quoted.length))
    return { found: false, text: '', slides: [], words: [], check: false };
  return {
    found: true,
    text: value,
    slides,
    words: quoted,
    check: hasUnsupportedNumber(value, [
      ...pages
        .filter((page) => slides.includes(page.page))
        .map((page) => page.text),
      ...words
        .filter((part) => quoted.includes(part.id))
        .map((part) => part.text),
    ]),
  };
}
