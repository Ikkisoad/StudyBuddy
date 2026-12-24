const GENERIC_TITLES = new Set([
  'untitled',
  'untitled document',
  'document',
  'presentation',
  'slide 1',
  'new document',
  'print',
  'pdf',
  'microsoft word',
  'scan',
  'scanned document',
  'noname',
  'no name',
  'no title',
]);

/**
 * Turns a filename like "genki_1-3rd_edition_workbook.pdf" or folder name like "yotsuba_vol_01" into a readable title.
 */
export function cleanFileNameToTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.(pdf|cbz|txt)$/i, '');
  const spaced = withoutExt
    .replace(/[_]+/g, ' ')
    .replace(/([a-z0-9])-(?=[a-zA-Z0-9])/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();

  return spaced || 'Untitled';
}

/**
 * Picks the best human-readable title from PDF metadata or falls back to cleaned filename.
 */
export function deriveProperTitle(rawPdfTitle: string | undefined | null, fileName: string): string {
  const cleaned = (rawPdfTitle ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/^microsoft word\s*[-–—]\s*/i, '')
    .replace(/^microsoft powerpoint\s*[-–—]\s*/i, '')
    .replace(/\.pdf$/i, '')
    .replace(/\.docx?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length >= 2) {
    const lower = cleaned.toLowerCase();
    // Ignore unhelpful generic titles or raw UUID/hash/numeric names
    const looksLikeId = /^[a-f0-9_-]{12,}$/i.test(cleaned) || /^\d+$/.test(cleaned);
    if (!GENERIC_TITLES.has(lower) && !looksLikeId && !lower.startsWith('untitled ')) {
      return cleaned;
    }
  }

  return cleanFileNameToTitle(fileName);
}
