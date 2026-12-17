// The palette's search. cmdk's default filter accepts letters scattered anywhere in the text, so
// "snip" would also find "Open settings"; here every typed word has to appear in the title or a
// keyword. The palette gives each item value = action id and keywords = [title, ...keywords].
const TITLE = 0;

export function filterAction(_id: string, search: string, keywords: string[] = []): number {
  const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;
  const title = (keywords[TITLE] ?? "").toLowerCase();
  const words = title.split(/\s+/).filter(Boolean);
  const extra = keywords.slice(1).map((keyword) => keyword.toLowerCase());
  if (!title) return 0;

  let total = 0;
  for (const token of tokens) {
    let score = 0;
    if (words.some((word) => word.startsWith(token))) score = 1;
    else if (extra.some((keyword) => keyword.startsWith(token))) score = 0.8;
    else if (title.includes(token)) score = 0.6;
    else if (extra.some((keyword) => keyword.includes(token))) score = 0.4;
    if (score === 0) return 0;
    total += score;
  }
  return total / tokens.length;
}
