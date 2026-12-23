import React from 'react';
import { render } from '@testing-library/react';
import { Language } from '../translations';
import { Faq } from './Faq';

describe('Faq', () => {
  const readText = (language: Language) => render(<Faq language={language} />).container.textContent!;

  test.each<[Language, string]>([
    ['en', 'For up to 4 months, separate 1-month GA Travelcards for CHF 465 each are cheaper still.'],
    ['de', 'Für höchstens 4 Monate sind einzelne GA-Monatskarten für je CHF 465 noch günstiger.'],
    ['fr', "Jusqu'à 4 mois, des cartes mensuelles AG à CHF 465 chacune sont encore moins chères."],
    ['it', 'Fino a 4 mesi, singole carte mensili AG a CHF 465 ciascuna costano ancora meno.'],
    // Romansh has the German FAQ
    ['rm', 'Für höchstens 4 Monate sind einzelne GA-Monatskarten für je CHF 465 noch günstiger.']
  ])('should say in "%s" up to when GAs for one month are the cheapest', (language, text) => {
    expect(readText(language)).toContain(text);
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should fill in all prices in "%s"', language => {
    expect(readText(language)).not.toMatch(/[{}]/);
  });
});
