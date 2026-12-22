export interface SbbPdfResult {
  found: number;        // all entries with a price
  tickets: number[];    // prices that count as travel costs
  excluded: string[];   // subscriptions and total lines
}

// Subscriptions are not travel costs (in all languages)
const SUBSCRIPTIONS = [
  // German
  'HALBTAX', 'HALBTAX PLUS', 'GA TRAVELCARD', 'GENERALABONNEMENT',
  'STRECKENABONNEMENT', 'GLEIS 7', 'TAGESKARTE GEMEINDE',
  // French
  'DEMI-TARIF', 'DEMI-TARIF PLUS', 'AG VOYAGEUR', 'ABONNEMENT GENERAL',
  'ABONNEMENT DE PARCOURS', 'CARTE JOURNALIERE COMMUNE',
  // Italian
  'METÀ-PREZZO', 'METÀ-PREZZO PLUS', 'AG VIAGGIATORI', 'ABBONAMENTO GENERALE',
  'ABBONAMENTO TRATTA', 'BIGLIETTO GIORNALIERO COMUNALE',
  // English (just in case)
  'HALF-FARE', 'HALF-FARE PLUS', 'GENERAL ABONNEMENT', 'GA TRAVEL CARD'
];

const TOTAL_LINE = /\b(TOTAL|TOTALE|SOMME|SUMA)\b/i;

// Any text followed by an amount and CHF. The text of a page arrives as one long line, so this
// must not be anchored to line ends: that would only find the last ticket of a page.
const ENTRY = /(.+?)\s+(\d{1,3}(?:['’]\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s+CHF/g;

// Reads the ticket prices from the text of an SBB order history, one line per page
export const parseSbbPdfText = (text: string): SbbPdfResult => {
  const result: SbbPdfResult = { found: 0, tickets: [], excluded: [] };

  for (const [, rawDescription, rawPrice] of Array.from(text.matchAll(ENTRY))) {
    result.found++;
    const description = rawDescription.trim().toUpperCase();
    const price = parseFloat(rawPrice.replace(/['’]/g, ''));
    if (isNaN(price) || price <= 0) continue;

    if (SUBSCRIPTIONS.some(name => description.includes(name)) || TOTAL_LINE.test(description)) {
      result.excluded.push(`${description} (${price} CHF)`);
    } else {
      result.tickets.push(price);
    }
  }

  return result;
};
