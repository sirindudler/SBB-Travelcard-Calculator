import { Language } from './translations';

export interface PurchaseLinks {
  halbtax: string;
  halbtaxPlus: string;
  ga: string;
  streckenabo: string;
  myride: string;
}

export const defaultLinks: PurchaseLinks = {
  halbtax: 'https://www.sbb.ch/de/billette-angebote/abos/halbtax.html',
  halbtaxPlus: 'https://www.sbb.ch/de/angebote/halbtax-plus',
  ga: 'https://www.sbb.ch/de/billette-angebote/abos/ga/ga-preise.html',
  streckenabo: 'https://www.sbb.ch/de/billette-angebote/abos/strecken-verbund-abo/streckenabonnemente.html',
  myride: 'https://myride.ch'
};

/** The same SBB pages in the other languages, as the German pages name them. SBB has no site in Romansh, so it keeps German. */
const localizedLinks: Partial<Record<Language, Partial<PurchaseLinks>>> = {
  en: {
    halbtax: 'https://www.sbb.ch/en/offers/half-fare-travelcard',
    halbtaxPlus: 'https://www.sbb.ch/en/offers/half-fare-travelcard-plus',
    ga: 'https://www.sbb.ch/en/offers/ga-travelcard',
    streckenabo: 'https://www.sbb.ch/en/offers/point-to-point-travelcard'
  },
  fr: {
    halbtax: 'https://www.sbb.ch/fr/offres/demi-tarif',
    halbtaxPlus: 'https://www.sbb.ch/fr/offres/demi-tarif-plus',
    ga: 'https://www.sbb.ch/fr/offres/ag',
    streckenabo: 'https://www.sbb.ch/fr/offres/abonnement-parcours'
  },
  it: {
    halbtax: 'https://www.sbb.ch/it/offerte/meta-prezzo',
    halbtaxPlus: 'https://www.sbb.ch/it/offerte/meta-prezzo-plus',
    ga: 'https://www.sbb.ch/it/offerte/ag',
    streckenabo: 'https://www.sbb.ch/it/offerte/abbonamento-percorso'
  }
};

/** SBB start page with the timetable search */
export const getSbbTimetableLink = (language: Language): string =>
  `https://www.sbb.ch/${language === 'rm' ? 'de' : language}`;

export const creatorLinks = {
  linkedin: 'https://www.linkedin.com/in/sirindudler/',
  kofi: 'https://ko-fi.com/E1E81JHNXY',
  website: 'https://sirindudler.ch'
};

/** Purchase links in the language of the user. Links that the user stored win. */
export const getStoredLinks = (language: Language): PurchaseLinks => {
  const links = { ...defaultLinks, ...localizedLinks[language] };
  const stored = localStorage.getItem('purchaseLinks');
  if (stored) {
    try {
      return { ...links, ...JSON.parse(stored) };
    } catch {
      return links;
    }
  }
  return links;
};

export const saveLinks = (links: PurchaseLinks): void => {
  localStorage.setItem('purchaseLinks', JSON.stringify(links));
};