export interface ScoreRow {
  displayName: string;
  score: number;
}

/**
 * Rank by score only. Equal scores share a place, and the next place is
 * skipped. Display order among ties is alphabetical and is not a tiebreaker.
 */
export function placements<T extends ScoreRow>(rows: readonly T[]) {
  const ordered = [...rows].sort(
    (a, b) => b.score - a.score || a.displayName.localeCompare(b.displayName),
  );
  return ordered.map((row) => {
    let ahead = 0;
    let tied = false;
    for (const other of ordered) {
      if (other.score > row.score) ahead += 1;
      if (other !== row && other.score === row.score) tied = true;
    }
    return { ...row, placement: ahead + 1, tied };
  });
}
