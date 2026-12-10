type Decision = 'keep' | 'reject';

export function dismissOtherCorridors(
  indices: readonly number[],
  previous: Readonly<Record<number, Decision>>,
): Record<number, Decision> {
  const next = {...previous};
  if (!indices.some(index => previous[index] === 'keep')) return next;
  for (const index of indices) {
    if (previous[index] === undefined) next[index] = 'reject';
  }
  return next;
}
