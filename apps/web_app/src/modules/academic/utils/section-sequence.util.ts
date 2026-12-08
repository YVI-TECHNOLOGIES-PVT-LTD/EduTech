export function indexToAlphabetical(index: number): string {
  if (!Number.isInteger(index) || index < 0) return 'A';
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function alphabeticalToIndex(name: string): number | null {
  const normalized = name.trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(normalized)) {
    return null;
  }
  let index = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    index = index * 26 + (normalized.charCodeAt(i) - 64);
  }
  return index - 1;
}

export function generateNextSectionNames(existingNames: string[], count: number): string[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  const safeCount = Math.min(count, 50);

  const existingSet = new Set(
    existingNames.map((n) => n.trim().toUpperCase()).filter((n) => n.length > 0),
  );

  let maxIndex = -1;
  for (const name of existingSet) {
    const idx = alphabeticalToIndex(name);
    if (idx !== null && idx > maxIndex) {
      maxIndex = idx;
    }
  }

  const generated: string[] = [];
  let candidateIdx = maxIndex + 1;

  while (generated.length < safeCount) {
    const candidate = indexToAlphabetical(candidateIdx);
    if (!existingSet.has(candidate)) {
      generated.push(candidate);
      existingSet.add(candidate);
    }
    candidateIdx += 1;
  }

  return generated;
}
