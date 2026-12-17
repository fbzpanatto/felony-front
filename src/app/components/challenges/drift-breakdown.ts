export function driftBreakdown(drift: number, speed: number, time: number) {
  const total = drift + speed + time;
  const rows = [
    { name: 'Drift', points: drift },
    { name: 'Velocidade', points: speed },
    { name: 'Tempo', points: time },
  ].map(row => ({ ...row, share: total ? Math.floor(row.points * 100 / total) : 0 }));
  if (!total) return rows;

  const missing = 100 - rows.reduce((sum, row) => sum + row.share, 0);
  const byRemainder = [...rows].sort((a, b) => (b.points * 100 % total) - (a.points * 100 % total));
  for (const row of byRemainder.slice(0, missing)) row.share++;
  return rows;
}
