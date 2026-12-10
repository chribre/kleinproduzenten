// Season of a product as text and as a position in the year.

const SHORT_MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

// Months as ranges, e.g. [3,4,5,9,10,11] -> "Mär–Mai, Sep–Nov";
// across new year [11,12,1,2] -> "Nov–Feb". Empty or all 12 -> "ganzjährig".
export function seasonText(months: number[]): string {
  if (months.length === 0 || months.length === 12) return 'ganzjährig';
  const inSeason = (m: number) => months.includes(((m - 1 + 12) % 12) + 1);
  // Start of each range: in season, the month before not
  const starts = months.filter((m) => !inSeason(m - 1)).sort((a, b) => a - b);
  return starts
    .map((start) => {
      let end = start;
      while (inSeason(end + 1)) end = (end % 12) + 1;
      return start === end ? SHORT_MONTHS[start - 1] : `${SHORT_MONTHS[start - 1]}–${SHORT_MONTHS[end - 1]}`;
    })
    .join(', ');
}

// Today as a share of the year (0 = 1 January, 1 = 31 December), for the marker
export function yearPosition(now: Date = new Date()): number {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return (now.getMonth() + (now.getDate() - 1) / daysInMonth) / 12;
}

export function isInSeason(months: number[], now: Date = new Date()): boolean {
  return months.length === 0 || months.includes(now.getMonth() + 1);
}
