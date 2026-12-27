export type PenPoint = { x: number; y: number };

// Pen marks live in a 1000 by 1000 box over the question. A tablet pen reports
// hundreds of points a second with 13 decimals each, so an ordinary study session
// used to grow too large to save. These steps keep the same visible line.
const TOLERANCE = 1;

const round = (value: number) => Math.round(value * 10) / 10;
export const roundPoint = (point: PenPoint): PenPoint => ({ x: round(point.x), y: round(point.y) });

/** Shortest distance from a point to the line between two others. */
export function distanceToSegment(point: PenPoint, from: PenPoint, to: PenPoint): number {
  const dx = to.x - from.x, dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const along = length ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length)) : 0;
  return Math.hypot(point.x - from.x - along * dx, point.y - from.y - along * dy);
}

/** Drops the points that do not change how the line looks. */
export function simplifyPoints(points: PenPoint[]): PenPoint[] {
  if (points.length < 3) return points.map(roundPoint);
  const keep = new Set([0, points.length - 1]);
  const parts: Array<[number, number]> = [[0, points.length - 1]];
  while (parts.length) {
    const [from, to] = parts.pop()!;
    let farthest = 0, at = -1;
    for (let index = from + 1; index < to; index += 1) {
      const distance = distanceToSegment(points[index], points[from], points[to]);
      if (distance > farthest) { farthest = distance; at = index; }
    }
    if (farthest > TOLERANCE) { keep.add(at); parts.push([from, at], [at, to]); }
  }
  return points.filter((_, index) => keep.has(index)).map(roundPoint);
}

/** Shrinks marks recorded before points were rounded; leaves the others untouched. */
export function compactDrawings<Stroke extends { points: PenPoint[] }>(drawings: Record<string, Stroke[]>): Record<string, Stroke[]> {
  return Object.fromEntries(Object.entries(drawings).map(([questionId, strokes]) => [questionId, strokes.map((stroke) =>
    stroke.points.some((point) => round(point.x) !== point.x || round(point.y) !== point.y)
      ? { ...stroke, points: simplifyPoints(stroke.points) }
      : stroke)]));
}

export function strokeTouches(points: PenPoint[], point: PenPoint, radius: number): boolean {
  return points.some((from, index) => distanceToSegment(point, from, points[index + 1] ?? from) <= radius);
}
