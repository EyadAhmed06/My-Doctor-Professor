import {
  checkDeck,
  hasUnsupportedNumber,
  splitDoctorWords,
} from './lecture-text';

const pages = [
  { page: 1, text: 'Heart failure' },
  { page: 2, text: 'Ejection fraction below 40% is reduced. Give 1,000 mg.' },
  { page: 3, text: '' },
  { page: 4, text: 'Loop diuretics relieve congestion' },
];
const words = [
  { id: 1, time: '12:05', text: 'This one comes in the exam' },
  { id: 2, time: null, text: 'Remember the ankles' },
];
const card = { front: 'What relieves congestion?', back: 'Loops', slides: [4] };

describe('lecture text', () => {
  it('keeps the doctor’s words whole and their times', () => {
    const parts = splitDoctorWords(
      '1\n00:12:05,120 --> 00:12:09,000\nThis one comes in the exam\n\n[1:02:03] المهم هنا الجرعة\nplain line',
    );
    expect(parts).toEqual([
      { id: 1, time: '12:05', text: 'This one comes in the exam' },
      { id: 2, time: '1:02:03', text: 'المهم هنا الجرعة plain line' },
    ]);
    const long = Array.from({ length: 200 }, (_, index) => `w${index}`);
    const cut = splitDoctorWords(long.join(' '));
    expect(cut.length).toBeGreaterThan(3);
    expect(cut.map((part) => part.text).join(' ')).toBe(long.join(' '));
    expect(splitDoctorWords(undefined)).toEqual([]);
  });

  it('drops anything that does not point at a real slide', () => {
    const deck = checkDeck(
      {
        cards: [
          { ...card, slides: [4, 99, 4], doctor_words: [1, 7] },
          { ...card, front: 'From a picture slide', slides: [3] },
          { ...card, front: 'No source', slides: [] },
          { ...card, back: '45 mg' },
          { ...card, back: ' Stroke \n\n Brain   injury\r\n' },
        ],
      },
      pages,
      words,
    );
    expect(deck.cards).toEqual([
      { ...card, slides: [4], words: [1], check: false },
      { ...card, back: '45 mg', slides: [4], words: [], check: true },
      {
        ...card,
        back: 'Stroke\nBrain injury',
        slides: [4],
        words: [],
        check: false,
      },
    ]);
    expect(deck.unused_slides).toEqual([1, 2]);
    expect(deck.picture_slides).toEqual([3]);
    expect(() => checkDeck({ cards: [] }, pages, words)).toThrow(
      'tied to a slide',
    );
    expect(() => checkDeck('nonsense', pages, words)).toThrow();
  });

  it('marks a number that its slide does not contain', () => {
    expect(hasUnsupportedNumber('Below 40%', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('1000 mg', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('٤٠', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('Below 45%', [pages[1].text])).toBe(true);
  });
});
