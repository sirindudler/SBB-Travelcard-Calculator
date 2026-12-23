/**
 * Reads a number the way people in Switzerland write it: 99.90, 99,90, 1'000 or 1’000.
 * A comma before groups of three digits separates thousands, because English users write
 * 1,000 and nobody enters a price with three decimals. Negative numbers count as zero.
 *
 * Returns '' for an empty field and for text that is not a number, never a part of it.
 */
export const parseAmount = (text: string): number | '' => {
  const compact = text.replace(/['’\s]/g, '');
  const normalized = /^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(compact)
    ? compact.replace(/,/g, '')
    : compact.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(normalized)) {
    return '';
  }
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.max(0, amount) : '';
};
