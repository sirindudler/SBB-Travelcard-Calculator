import { parseSbbPdfText } from './parseSbbPdf';

const sum = (text: string) => parseSbbPdfText(text).tickets.reduce((a, b) => a + b, 0);

describe('parseSbbPdfText', () => {
  test('counts every ticket when a page ends with a price', () => {
    expect(parseSbbPdfText('Zürich HB - Bern 51.00 CHF Bern - Zürich HB 51.00 CHF\n').tickets).toEqual([51, 51]);
  });

  test('counts every ticket when a page ends with other text', () => {
    expect(sum('Zürich HB - Bern 51.00 CHF Bern - Zürich HB 51.00 CHF Seite 1 von 1\n')).toBe(102);
  });

  test('counts all pages when only one of them ends with a price', () => {
    expect(sum('Zürich - Bern 51.00 CHF Bern - Thun 10.40 CHF Seite 1\nThun - Spiez 5 CHF Spiez - Brig 20.60 CHF\n')).toBe(87);
  });

  test('leaves out subscriptions and total lines', () => {
    const result = parseSbbPdfText('Halbtax 195.00 CHF Zürich - Bern 25.50 CHF Total 220.50 CHF\n');
    expect(result.tickets).toEqual([25.5]);
    expect(result.excluded).toHaveLength(2);
  });

  test('reads amounts with thousands separators', () => {
    expect(parseSbbPdfText("Generalabonnement 4’095.00 CHF Zürich - Bern 51.00 CHF Gruppe 1'020.50 CHF\n").tickets).toEqual([51, 1020.5]);
  });

  test('finds nothing in unrelated text', () => {
    expect(parseSbbPdfText('Hello world\n').found).toBe(0);
  });
});
