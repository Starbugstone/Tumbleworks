/** Pairs values with consecutive level IDs, starting at `first`: a table of runs names one ID per run instead of one per level. */
export const numbered = <T>(first: string, values: readonly T[]): [string, T][] => {
  const [kind, number] = first.split('-');
  return values.map((value, index) => [`${kind}-${Number(number) + index}`, value]);
};
