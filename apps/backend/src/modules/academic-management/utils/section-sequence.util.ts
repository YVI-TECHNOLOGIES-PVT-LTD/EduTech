/**
 * Converts a 0-based index into an Excel-style alphabetical section identifier:
 * 0 -> "A", 25 -> "Z", 26 -> "AA", 27 -> "AB", ...
 */
export function indexToAlphabetical(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(`Section index must be a non-negative integer, got ${index}`);
  }
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/**
 * Parses a standard 1-2 character uppercase alphabetical section identifier
 * ("A".."ZZ") back to a 0-based index, or returns null for custom names
 * (e.g., "ALPHA", "SCI-1", "101") so non-standard names do not skew A, B, C generation.
 */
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

/**
 * Generates `count` sequential alphabetical section names continuing after the
 * highest existing standard alphabetical section name, while skipping any
 * collisions with existing section names (case-insensitive).
 */
export function generateNextSectionNames(existingNames: string[], count: number): string[] {
  if (!Number.isInteger(count) || count <= 0) {
    return [];
  }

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

  while (generated.length < count) {
    const candidate = indexToAlphabetical(candidateIdx);
    if (candidate.length > 10) {
      throw new Error('Generated section name exceeds 10-character limit');
    }
    if (!existingSet.has(candidate)) {
      generated.push(candidate);
      existingSet.add(candidate);
    }
    candidateIdx += 1;
  }

  return generated;
}
