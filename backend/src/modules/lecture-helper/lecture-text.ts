/** Pure text rules for the lecture helper: what goes in, and what may come out. */
export type LecturePage = { page: number; text: string };
export type DoctorWords = { id: number; time: string | null; text: string };
export type LectureCard = {
  front: string;
  back: string;
  slides: number[];
  /** Parts of the doctor's words that belong to this card. */
  words: number[];
  /** It states a number that its sources do not contain. */
  check: boolean;
};
export type LectureDeck = {
  cards: LectureCard[];
  /** Slides with text that no card points to. */
  unused_slides: number[];
  /** Slides without readable text, usually pictures. */
  picture_slides: number[];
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
const text = (value: unknown, maximum: number): string => {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > maximum
    ? `${clean.slice(0, maximum - 1).trimEnd()}…`
    : clean;
};
/** Like `text`, but a list keeps one item on each line. */
const lines = (value: unknown, maximum: number): string => {
  if (typeof value !== 'string') return '';
  const clean = value
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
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

/** Keep only cards that point at real slides of this lecture. */
export function checkDeck(
  raw: unknown,
  pages: LecturePage[],
  words: DoctorWords[],
): LectureDeck {
  const slideText = new Map(
    pages
      .filter((page) => page.text.trim())
      .map((page) => [page.page, page.text]),
  );
  const wordText = new Map(words.map((part) => [part.id, part.text]));
  const slides = new Set(slideText.keys());
  const wordIds = new Set(wordText.keys());
  const cards = list(object(raw).cards)
    .map((item): LectureCard => {
      const card = object(item);
      const front = text(card.front, 400);
      const back = lines(card.back, 700);
      const cited = known(card.slides, slides);
      const quoted = known(card.doctor_words, wordIds).slice(0, 2);
      return {
        front,
        back,
        slides: cited,
        words: quoted,
        check: hasUnsupportedNumber(`${front} ${back}`, [
          ...cited.map((slide) => slideText.get(slide) ?? ''),
          ...quoted.map((id) => wordText.get(id) ?? ''),
        ]),
      };
    })
    .filter((card) => card.front && card.back && card.slides.length)
    .slice(0, 100);
  if (!cards.length) throw new Error('The answer has no cards tied to a slide');
  const used = new Set(cards.flatMap((card) => card.slides));
  return {
    cards,
    unused_slides: [...slides].filter((slide) => !used.has(slide)),
    picture_slides: pages
      .filter((page) => !page.text.trim())
      .map((page) => page.page),
  };
}
