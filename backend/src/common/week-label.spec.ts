import { weekLabel } from './week-label';

describe('weekLabel', () => {
  it('shows the number unless the instructor chose the name alone', () => {
    expect(weekLabel({ weekNumber: 2, title: 'Midterms' })).toBe('Week 2');
    expect(weekLabel({ weekNumber: 2, title: 'Midterms', showNumber: true })).toBe('Week 2');
    expect(weekLabel({ weekNumber: 2, title: 'Midterms', showNumber: false })).toBe('Midterms');
  });

  it('never leaves a week without a label', () => {
    expect(weekLabel({ weekNumber: 2, title: null, showNumber: false })).toBe('Week 2');
  });
});
