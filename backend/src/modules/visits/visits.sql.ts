/** Days follow the students' clock, not the server's. */
const TODAY = `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date`;

export const RECORD_VISIT_SQL = `INSERT INTO site_visits (visitor_id, visited_on) VALUES ($1, ${TODAY}) ON CONFLICT DO NOTHING`;

export const FORGET_VISITOR_SQL = `DELETE FROM site_visits WHERE visitor_id=$1`;

/** Each browser counts once in every figure, however many days it came back. */
export const VISITOR_COUNTS_SQL = `
  SELECT COUNT(DISTINCT visitor_id) FILTER(WHERE visited_on=${TODAY})::int AS today,
    COUNT(DISTINCT visitor_id) FILTER(WHERE visited_on>${TODAY} - 7)::int AS last_7_days,
    COUNT(DISTINCT visitor_id) FILTER(WHERE visited_on<=${TODAY} - 7 AND visited_on>${TODAY} - 14)::int AS previous_7_days,
    COUNT(DISTINCT visitor_id)::int AS total,
    MIN(visited_on)::text AS since
  FROM site_visits`;
