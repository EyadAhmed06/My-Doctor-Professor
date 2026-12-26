import {
  checkAnswer,
  checkNotes,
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
    const notes = checkNotes(
      {
        sections: [
          {
            title: 'Treatment',
            points: [
              { text: 'Loops relieve congestion', slides: [4, 99, 4] },
              { text: 'Invented', slides: [99] },
              { text: 'From a picture slide', slides: [3] },
            ],
            doctor_words: [1, 7],
          },
          { title: 'Nothing left', points: [], doctor_words: [2] },
        ],
        cards: [card, { front: 'No source', back: 'x', slides: [] }],
      },
      pages,
      words,
    );
    expect(notes.sections).toEqual([
      {
        title: 'Treatment',
        points: [
          { text: 'Loops relieve congestion', slides: [4], check: false },
        ],
        words: [1],
      },
    ]);
    expect(notes.cards).toHaveLength(1);
    expect(notes.unused_slides).toEqual([1, 2]);
    expect(notes.picture_slides).toEqual([3]);
    expect(() => checkNotes({ sections: [], cards: [] }, pages, words)).toThrow(
      'tied to a slide',
    );
    expect(() => checkNotes('nonsense', pages, words)).toThrow();
  });

  it('marks a number that its slide does not contain', () => {
    expect(hasUnsupportedNumber('Below 40%', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('1000 mg', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('٤٠', [pages[1].text])).toBe(false);
    expect(hasUnsupportedNumber('Below 45%', [pages[1].text])).toBe(true);
  });

  it('treats an answer without a source as not in the lecture', () => {
    const missing = {
      found: false,
      text: '',
      slides: [],
      words: [],
      check: false,
    };
    expect(
      checkAnswer(
        { found: true, answer: 'Trust me', slides: [99], doctor_words: [] },
        pages,
        words,
      ),
    ).toEqual(missing);
    expect(
      checkAnswer(
        {
          found: true,
          answer: 'First.\n\nThen  this.',
          slides: [4],
          doctor_words: [1],
        },
        pages,
        words,
      ),
    ).toEqual({
      found: true,
      text: 'First.\nThen this.',
      slides: [4],
      words: [1],
      check: false,
    });
    expect(() => checkAnswer({}, pages, words)).toThrow();
  });
});
