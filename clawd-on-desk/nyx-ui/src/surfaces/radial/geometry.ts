/** Where item `index` of `count` sits on a ring of `radius` px: the first at the top, then clockwise. Rounded to 0.1 px. */
export function itemPosition(index: number, count: number, radius: number): { x: number; y: number } {
  if (count <= 0) return { x: 0, y: 0 };
  const angle = (index / count) * 2 * Math.PI;
  const round = (value: number) => Math.round(value * 10) / 10 + 0; // + 0 turns -0 into 0
  return { x: round(radius * Math.sin(angle)), y: round(-radius * Math.cos(angle)) };
}
