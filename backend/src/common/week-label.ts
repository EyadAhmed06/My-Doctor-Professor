type LabelledWeek = { weekNumber: number; title?: string | null; showNumber?: boolean };

/** "Week 3", or only the name when the instructor chose not to show the number. */
export function weekLabel(week: LabelledWeek): string {
  return week.showNumber === false && week.title ? week.title : `Week ${week.weekNumber}`;
}
