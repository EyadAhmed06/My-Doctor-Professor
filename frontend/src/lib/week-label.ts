type LabelledWeek = { weekNumber?: number | null; title?: string | null; showNumber?: boolean };

/** Whether only the instructor's own name is shown, without "Week N". */
function nameOnly(week: LabelledWeek) {
  return week.showNumber === false && Boolean(week.title);
}

/** Short label: "Week 3", or the name alone. */
export function weekLabel(week: LabelledWeek, word = "Week") {
  return nameOnly(week) ? week.title! : `${word} ${week.weekNumber ?? ""}`.trim();
}

/** Full label: "Week 3 · Heart failure", or the name alone. */
export function weekHeading(week: LabelledWeek, separator = " · ", word = "Week") {
  return nameOnly(week) || !week.title ? weekLabel(week, word) : `${weekLabel(week, word)}${separator}${week.title}`;
}

/** The name to show beside weekLabel, or nothing when the label already is the name. */
export function weekSubtitle(week: LabelledWeek) {
  return nameOnly(week) ? null : week.title || null;
}
