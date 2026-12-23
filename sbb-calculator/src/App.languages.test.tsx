import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { Language, translations } from './translations';

const mocks = vi.hoisted(() => ({ pages: [] as string[][], save: vi.fn() }));

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({
    promise: mocks.pages.length === 0
      ? Promise.reject(new Error('Invalid PDF structure.'))
      : Promise.resolve({
          numPages: mocks.pages.length,
          getPage: async (page: number) => ({
            getTextContent: async () => ({ items: mocks.pages[page - 1].map(str => ({ str })) })
          })
        })
  })
}));
vi.mock('html2canvas', () => ({ default: async () => ({ width: 1, height: 1, toDataURL: () => '' }) }));
vi.mock('jspdf', () => ({
  default: class {
    internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
    rect = () => this;
    clip = () => this;
    discardPath = () => this;
    addImage = () => {};
    save = mocks.save;
  }
}));

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('scrollTo', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Words of the texts that were only there in English. None of them exists in the other languages. */
const ENGLISH = /\b(months|monthly|annual price|regular|remaining|(non-)?covered|routes?|pass for|reloads|full-price|found|adjusting|clear|processing|extracted|please|e\.g\.)\b/i;

const renderIn = (language: Language) => {
  const { container } = render(<MemoryRouter><App /></MemoryRouter>);
  fireEvent.change(screen.getByDisplayValue('English'), { target: { value: language } });

  const t = (key: string, params: Record<string, string | number> = {}) =>
    Object.entries(params).reduce((text, [param, value]) => text.replace(`{${param}}`, String(value)), translations[language][key]);
  const section = container.querySelector<HTMLElement>('[data-results-section]')!;
  const readResults = () => section.textContent!.replace(/’/g, "'");
  const enter = (key: string, value: string) => fireEvent.change(screen.getByPlaceholderText(t(key)), { target: { value } });
  const click = (key: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(t(key)) }));

  return {
    container,
    t,
    readResults,
    enter,
    click,
    setMonths: (value: string) => fireEvent.change(screen.getAllByRole('slider')[0], { target: { value } }),
    openCards: () => {
      section.querySelectorAll('button[aria-expanded="false"]').forEach(card => fireEvent.click(card));
      Array.from(section.querySelectorAll('h3'))
        .filter(title => title.textContent!.includes('🚂'))
        .forEach(title => fireEvent.click(title));
    }
  };
};

const translated: Language[] = ['de', 'fr', 'it', 'rm'];

describe('Texts in the other languages', () => {
  test.each(translated)('should cover the monthly GA and the Streckenabo in "%s"', language => {
    const { t, readResults, setMonths, openCards, click } = renderIn(language);
    setMonths('6');
    openCards();
    click('additionalInfo');

    const results = readResults();
    expect(results).toContain(`${t('gaMonthlyPayment', { months: 6 })}CHF 2'190`);
    expect(results).toContain(
      `${t('ga')} (${t('secondClass')}): CHF 365 × 6 ${t('months')}✓ ${t('gaMonthlyPricing', { months: 6 })}${t('gaMonthlyPaymentInfo', { months: 6 })}`
    );
    expect(results).toContain(t('annualPriceWouldBe', { cost: "CHF 4'095" }));
    expect(results).toContain(`${t('streckenabo')} - ${t('route')} 1 (6 ${t('months')})`);
    expect(results).toContain(t('streckenaboForMonths', { months: 6, cost: "≈ CHF 1'152" }) + t('monthlyPass', { cost: '≈ CHF 192' }));
    expect(results).toContain(t('annualPriceWouldBe', { cost: "≈ CHF 1'728" }));
    expect(results).toContain(t('savedMonthly', { amount: 'CHF 27' }));
    expect(results).not.toMatch(ENGLISH);
  });

  test.each<Language>(['en', ...translated])('should say what GAs for one month are in "%s"', language => {
    const { t, readResults, setMonths, openCards } = renderIn(language);
    openCards();
    ([['1', 'month'], ['2', 'months']] as const).forEach(([months, unit]) => {
      setMonths(months);
      expect(readResults()).toContain(
        `${t('gaOneMonth')} (${t('secondClass')}): CHF 465 × ${months} ${t(unit)}${t('gaOneMonthInfo')}${t('annualPriceWouldBe', { cost: "CHF 4'095" })}`
      );
      expect(readResults()).not.toContain(t('gaMonthlyPaymentInfo', { months: 6 }));
      if (language !== 'en') {
        expect(readResults()).not.toMatch(ENGLISH);
      }
    });
  });

  test.each(translated)('should cover Halbtax tickets next to Halbtax Plus in "%s"', language => {
    const { t, readResults, openCards, click } = renderIn(language);
    click('enabled');
    openCards();
    // CHF 1039.20 of Halbtax tickets, CHF 39.20 more than the smallest credit
    expect(readResults()).toContain(
      `${t('halbtaxTicketsAfterCredit')}${t('halbtaxTicketsAfterCreditCost', { cost: 'CHF 39' })}`
    );
    expect(readResults()).not.toMatch(ENGLISH);
  });

  test.each(translated)('should cover the GA Night with other tickets in "%s"', language => {
    const { container, t, readResults, enter, openCards, click } = renderIn(language);
    fireEvent.change(container.querySelector('select option[value="jugend"]')!.parentElement!, { target: { value: 'jugend' } });
    fireEvent.click(screen.getByLabelText(t('ganightCheckbox')));
    click('additionalBudgetHelp');
    openCards();

    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '100' } });
    expect(readResults()).toContain(`${t('ganight')} (${t('secondClass')}): CHF 99`);
    expect(readResults()).toContain(`${t('ganightPlusTickets')}${t('ganightNonCovered', { cost: 'CHF 100' })}`);
    expect(readResults()).not.toMatch(ENGLISH);

    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '1000' } });
    expect(readResults()).toContain(
      `${t('ganightPlusHalbtax')}${t('halbtaxLabel')} CHF 120${t('ganightNonCoveredHalbtax', { cost: 'CHF 500' })}`
    );
    expect(readResults()).not.toMatch(ENGLISH);

    // CHF 1200 of Halbtax tickets, CHF 200 more than the smallest credit
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '2400' } });
    const package1000 = `${t('ganightPlusHalbtaxPlus')}${t('halbtaxLabel')} CHF 120${t('halbtaxPlus', { credit: 1000 })}: CHF 600`
      + t('creditCovered', { cost: "CHF 1'000" });
    expect(readResults()).toContain(package1000);
    expect(readResults()).toContain(t('reloadTotal', { cost: 'CHF 120' }));
    expect(readResults()).not.toMatch(ENGLISH);
    click('enabled');
    expect(readResults()).toContain(package1000 + t('halbtaxTicketsAfterCreditCost', { cost: 'CHF 200' }));
    expect(readResults()).not.toMatch(ENGLISH);

    // The GA Night covers everything, so nothing else is ever worth it
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '' } });
    enter('placeholderTrips', '5');
    click('additionalInfo');
    expect(readResults()).toContain(`${t('noBreakEvenPoints')}${t('noBreakEvenPointsHelp')}`);
    expect(readResults()).not.toMatch(ENGLISH);
  });

  test.each(translated)('should cover the route input in "%s"', language => {
    const { container, t, click } = renderIn(language);
    const summary = () => container.textContent!.replace(/’/g, "'");
    expect(summary()).toContain(t('routeNamedCost', { name: `${t('route')} 1`, cost: "CHF 2'078", months: 12 }));

    click('lookupPrice');
    const [from, to] = ['placeholderFrom', 'placeholderTo'].map(key => screen.getByPlaceholderText(t(key)));
    expect(from).toHaveAttribute('placeholder', expect.stringContaining('Zürich HB'));
    container.querySelectorAll('[placeholder]').forEach(input => expect(input.getAttribute('placeholder')).not.toMatch(ENGLISH));

    fireEvent.click(screen.getByLabelText(t('priceAlreadyHalbtax')));
    expect(container).toHaveTextContent(t('routesWithHalbtax', { count: 1, routes: t('routesWithHalbtaxOne') }));
    click('addRoute');
    fireEvent.click(screen.getAllByLabelText(t('priceAlreadyHalbtax'))[1]);
    expect(container).toHaveTextContent(t('routesWithHalbtax', { count: 2, routes: t('routesWithHalbtaxMany') }));

    fireEvent.change(from, { target: { value: 'Bern' } });
    fireEvent.change(to, { target: { value: 'Thun' } });
    expect(summary()).toContain('Bern ↔ Thun: CHF');
  });

  test.each<[Language, RegExp]>([
    ['en', /Check whether the SBB price includes the Half Fare discount.*tick "Price already calculated with Half Fare Travelcard"/],
    ['de', /Prüfen, ob der SBB-Preis bereits den Halbtax-Rabatt enthält.*«Preis bereits mit Halbtax berechnet» ankreuzen/],
    ['fr', /Vérifier si le prix des CFF comprend déjà la réduction Demi-tarif.*cocher « Prix déjà calculé avec Demi-tarif »/],
    ['it', /Verificare se il prezzo delle FFS comprende già lo sconto Metà-prezzo.*selezionare «Prezzo già calcolato con Metà-prezzo»/],
    ['rm', /Controllar sch'il pretsch da la VFF cuntegna gia la reducziun da mesa taxa.*tscherner «Pretsch gia calculà cun bigliet da mesa taxa»/]
  ])('should tell to check the SBB price for the Halbtax discount in "%s"', (language, hint) => {
    const { t, click } = renderIn(language);
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    click('lookupPrice');
    expect(screen.getByText(hint)).toBeInTheDocument();
    // The option that the hint names
    expect(screen.getByLabelText(t('priceAlreadyHalbtax'))).toBeInTheDocument();
  });

  test.each<[Language, RegExp]>([
    ['en', /Supersaver ticket.*enter the normal full price, not the Supersaver price/],
    ['de', /Sparbillett: den normalen Vollpreis eingeben, nicht den Preis des Sparbilletts/],
    ['fr', /billet dégriffé.*saisir le plein tarif normal, pas le prix du billet dégriffé/],
    ['it', /biglietto risparmio.*inserire il prezzo intero normale, non quello del biglietto risparmio/],
    ['rm', /«Sparbillett».*endatar il pretsch cumplain normal, betg il pretsch dal bigliet da spargn/]
  ])('should tell not to enter the price of a saver ticket in "%s"', (language, hint) => {
    const { container, click } = renderIn(language);
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    click('lookupPrice');
    // For everyone, also next to the hint about the price for children
    ['erwachsene', 'kind'].forEach(value => {
      fireEvent.change(container.querySelector('select option[value="kind"]')!.parentElement!, { target: { value } });
      expect(screen.getByText(hint)).toBeInTheDocument();
    });
  });

  describe('for children', () => {
    const chooseChild = (container: HTMLElement) =>
      fireEvent.change(container.querySelector('select option[value="kind"]')!.parentElement!, { target: { value: 'kind' } });

    test.each<[Language, RegExp, RegExp]>([
      ['en', /pay half the adult price.*tick "Already child prices \(half the adult price\)"/, /is also the child price.*tick "Already child prices/],
      ['de', /halben Preis für Erwachsene.*«Bereits Kinderpreise \(halber Preis für Erwachsene\)» ankreuzen/, /auch der Kinderpreis.*«Bereits Kinderpreise/],
      ['fr', /la moitié du prix adulte.*cocher « Déjà des prix enfant \(moitié du prix adulte\) »/, /aussi le prix enfant.*« Déjà des prix enfant/],
      ['it', /la metà del prezzo per adulti.*selezionare «Già prezzi per bambini \(metà del prezzo per adulti\)»/, /anche il prezzo per bambini.*«Già prezzi per bambini/],
      ['rm', /la mesadad dal pretsch per creschids.*tscherner «Gia pretschs per uffants \(mesadad dal pretsch per creschids\)»/, /er il pretsch per uffants.*«Gia pretschs per uffants/]
    ])('should tell which price to enter in "%s"', (language, hint, lookupHint) => {
      const { container, t, click } = renderIn(language);
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(t('alreadyChildPrices'))).not.toBeInTheDocument();

      chooseChild(container);
      click('lookupPrice');
      click('additionalBudgetHelp');
      expect(screen.getByText(lookupHint)).toBeInTheDocument();
      expect(screen.queryByLabelText(t('priceAlreadyHalbtax'))).not.toBeInTheDocument();
      expect(screen.queryByLabelText(t('additionalBudgetAlreadyHalbtax'))).not.toBeInTheDocument();
      expect(screen.getAllByLabelText(t('alreadyChildPrices'))).toHaveLength(2); // The route and the budget
      fireEvent.click(screen.getAllByLabelText(t('alreadyChildPrices'))[0]);
      expect(container).toHaveTextContent(t('alreadyChildPrice'));
      expect(container).toHaveTextContent(t('routesWithChildPrice', { count: 1, routes: t('routesWithHalbtaxOne') }));

      ['simpleInput', 'directInput', 'pdfInput'].forEach(mode => {
        fireEvent.click(screen.getByRole('tab', { name: t(mode) }));
        expect(screen.getByText(hint)).toBeInTheDocument();
        expect(screen.getAllByLabelText(t('alreadyChildPrices')).length).toBeGreaterThan(0);
        expect(screen.queryByLabelText(t('pdfAlreadyHalbtax'))).not.toBeInTheDocument();
      });
    });

    test.each<[Language, RegExp]>([
      ['en', /^With the Junior Travelcard \(CHF 30 per child and year\), children travel free when a parent with a valid ticket or travelcard/],
      ['de', /^Mit der Junior-Karte \(CHF 30 pro Kind und Jahr\) fahren Kinder gratis, wenn ein Elternteil mit gültigem Ticket oder Abo/],
      ['fr', /^Avec la carte Junior \(CHF 30 par enfant et par an\), les enfants voyagent gratuitement .* parent muni d'un billet ou d'un abonnement valable/],
      ['it', /^Con la carta Junior \(CHF 30 all'anno per bambino\), i bambini viaggiano gratis .* genitore con un biglietto o un abbonamento valido/],
      ['rm', /^Cun la carta Junior \(«Junior-Karte», CHF 30 per uffant ed onn\) viagian uffants gratuitamain, sch'in genitur cun in bigliet u in abonnament valaivel/]
    ])('should mention the Junior-Karte to children only and not compare it in "%s"', (language, hint) => {
      const { container, t, readResults } = renderIn(language);
      const select = container.querySelector('select option[value="kind"]')!.parentElement as HTMLSelectElement;
      Array.from(select.options, option => option.value).forEach(value => {
        fireEvent.change(select, { target: { value } });
        expect(screen.queryAllByText(hint)).toHaveLength(value === 'kind' ? 1 : 0);
      });

      chooseChild(container);
      ['simpleInput', 'directInput', 'pdfInput'].forEach(mode => {
        fireEvent.click(screen.getByRole('tab', { name: t(mode) }));
        expect(screen.getByText(hint)).toBeInTheDocument();
        expect(readResults()).not.toContain('Junior');
      });
    });

    test.each<Language>(['en', ...translated])('should not mention a Halbtax anywhere in the results in "%s"', language => {
      const { container, t, readResults, openCards, click } = renderIn(language);
      chooseChild(container);
      click('additionalInfo');
      fireEvent.click(screen.getByLabelText(t('ganightCheckbox')));
      click('additionalBudgetHelp');
      const setBudget = (value: string) => fireEvent.change(screen.getByPlaceholderText('0'), { target: { value } });
      const expectNoHalbtax = () => {
        ['halbtaxOnly', 'halbtaxLabel', 'actualHalbtaxBreakEven', 'ganightPlusHalbtax', 'ganightPlusHalbtaxPlus', 'halbtaxTicketsAfterCredit', 'ganightPlusTickets']
          .forEach(key => expect(readResults()).not.toContain(t(key)));
        if (language !== 'en') {
          expect(readResults()).not.toMatch(ENGLISH);
        }
      };

      setBudget('1000');
      openCards();
      // CHF 2078.40 for the route and CHF 1000 at full price
      expect(readResults()).toContain(t('childTicketPrices', { cost: "CHF 1'539" }));
      expect(readResults()).toContain(`${t('ganightPlusChildTickets')}${t('ganightNonCovered', { cost: 'CHF 500' })}`);
      expect(readResults()).toContain(`${t('halbtaxPlus', { credit: 1000 })}: CHF 600${t('creditCovered', { cost: "CHF 1'000" })}`);
      expectNoHalbtax();

      setBudget('2400');
      const packageForChild = `${t('ganightPlusHalbtaxPlusOnly')}${t('halbtaxPlus', { credit: 1000 })}: CHF 600${t('creditCovered', { cost: "CHF 1'000" })}`;
      expect(readResults()).toContain(`${t('ganight')} + ${t('halbtaxPlus', { credit: 1000 })}CHF 819`);
      expect(readResults()).toContain(packageForChild);
      expectNoHalbtax();
      click('enabled');
      expect(readResults()).toContain(packageForChild + t('childTicketPrices', { cost: 'CHF 200' }));
      expectNoHalbtax();
    });

    test.each<Language>(['en', ...translated])('should name the tickets next to a monthly GA in "%s"', language => {
      const { container, t, readResults, setMonths, openCards, click } = renderIn(language);
      chooseChild(container);
      setMonths('6');
      click('additionalBudgetHelp');
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '400' } });
      openCards();
      expect(readResults()).toContain(t('gaLaterChildTickets', { cost: 'CHF 100' }));
      expect(readResults()).not.toContain(t('halbtaxLabel'));
    });

    test.each<[Language, string, string, string]>([
      ['en', 'GA Travelcard with annual payment, cancelled after 6 months (CHF 808.80 back)', 'GA (6 months, then cancelled)',
        "GA Travelcard (2nd Class), annual price, paid at purchase: CHF 1'780.00✓ Money back after 6 months: CHF 808.80 (refund of CHF 818.80 minus a processing fee of CHF 10.00)Remaining cost of the GA: CHF 971.20"],
      ['de', 'GA mit jährlicher Zahlung, nach 6 Monaten gekündigt (CHF 808.80 zurück)', 'GA (6 Monate, dann gekündigt)',
        "GA (2. Klasse), Jahrespreis, beim Kauf bezahlt: CHF 1'780.00✓ Rückerstattung nach 6 Monaten: CHF 808.80 (CHF 818.80 abzüglich CHF 10.00 Bearbeitungsgebühr)Verbleibende Kosten für das GA: CHF 971.20"],
      ['fr', 'AG avec paiement annuel, résilié après 6 mois (CHF 808.80 remboursés)', 'AG (6 mois, puis résilié)',
        "AG (2ème classe), prix annuel, payé à l'achat: CHF 1'780.00✓ Remboursement après 6 mois: CHF 808.80 (CHF 818.80 moins CHF 10.00 de frais de traitement)Coût restant de l'AG: CHF 971.20"],
      ['it', 'AG con pagamento annuale, disdetto dopo 6 mesi (CHF 808.80 rimborsati)', 'AG (6 mesi, poi disdetto)',
        "AG (2a classe), prezzo annuale, pagato all'acquisto: CHF 1'780.00✓ Rimborso dopo 6 mesi: CHF 808.80 (CHF 818.80 meno CHF 10.00 di spese amministrative)Costo rimanente dell'AG: CHF 971.20"],
      ['rm', 'AG cun pajament annual, disditg suenter 6 mais (CHF 808.80 enavos)', 'AG (6 mais, lura disditg)',
        "AG (2. classa), pretsch annual, pajà tar la cumpra: CHF 1'780.00✓ Rembursament suenter 6 mais: CHF 808.80 (CHF 818.80 minus CHF 10.00 taxa d'elavuraziun)Custs restants da l'AG: CHF 971.20"]
    ])('should say what a cancelled GA costs first and what comes back in "%s"', (language, name, shortName, card) => {
      const { container, t, readResults, setMonths, openCards, click, enter } = renderIn(language);
      const readBar = () => container.querySelector('.fixed button')!.textContent!.replace(/’/g, "'");
      chooseChild(container);
      setMonths('6');
      enter('placeholderTrips', '5');
      enter('placeholderCost', '200');
      click('additionalInfo');
      openCards();
      const info = t('gaCancelledInfo', { percent: 9, months: 6 });
      expect(readResults()).toContain(`${t('bestOption')}${name}CHF 971`);
      expect(readResults()).toContain(card.replace(/\(2.*?\)/, `(${t('secondClass')})`) + info + t('unlimitedTravel'));
      expect(readResults()).not.toContain(t('annualPriceWouldBe', { cost: "CHF 1'780" }));
      expect(readResults()).not.toContain(t('gaMonthlyPaymentInfo', { months: 6 }));
      expect(readBar()).toBe(`${t('bestOption')}${shortName}CHF 971`);
      if (language !== 'en') {
        expect(readResults()).not.toMatch(ENGLISH);
      }

      // Three GAs for one month cost less, and a whole year gives nothing back
      ['3', '12'].forEach(months => {
        setMonths(months);
        expect(readResults()).not.toContain(info);
      });
    });

    test.each<Language>(['en', ...translated])('should only offer the other settings in "%s"', language => {
      const { container, t, click } = renderIn(language);
      click('halbtaxSettingsTitle');
      fireEvent.click(screen.getByLabelText(t('hasExistingHalbtax')));
      const button = (key: string) => screen.getByRole('button', { name: new RegExp(`^${t(key)}`) });
      expect(button('halbtaxSettingsTitle')).toHaveTextContent(/1$/);

      chooseChild(container);
      expect(screen.queryByLabelText(t('hasExistingHalbtax'))).not.toBeInTheDocument();
      expect(screen.queryByLabelText(t('getFreeHalbtax'))).not.toBeInTheDocument();
      expect(button('extraSubscriptionsTitle')).not.toHaveTextContent(/1$/); // The hidden setting does not count
      fireEvent.click(screen.getByLabelText(new RegExp(`^${t('hundePass').replace(/[()]/g, '\\$&')}`)));
      expect(button('extraSubscriptionsTitle')).toHaveTextContent(/1$/);
    });
  });

  test.each<[Language, RegExp, RegExp]>([
    ['en', /^I am 16 to 24 years old/, /^Under 16, choose "Child \(6-16 years\)"/],
    ['de', /^Ich bin 16 bis 24 Jahre alt/, /^Unter 16 Jahren «Kind \(6-16 Jahre\)» wählen/],
    ['fr', /^J'ai entre 16 et 24 ans/, /^Moins de 16 ans : choisir « Enfant \(6-16 ans\) »/],
    ['it', /^Ho tra 16 e 24 anni/, /^Sotto i 16 anni, scegliere «Bambini \(6-16 anni\)»/],
    ['rm', /^Jau hai tranter 16 e 24 onns/, /^Sut 16 onns, tscherner «Uffants \(6-16 onns\)»/]
  ])('should only ask travellers with disabilities whether they are under 25 in "%s"', (language, label, hint) => {
    const { container, t, readResults } = renderIn(language);
    const select = container.querySelector('select option[value="behinderung"]')!.parentElement as HTMLSelectElement;
    const readStreckenabo = () => readResults().match(new RegExp(`${t('estimate')}≈ (CHF [\\d']+)`))![1];

    ['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior'].forEach(value => {
      fireEvent.change(select, { target: { value } });
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
      expect(screen.queryByText(hint)).not.toBeInTheDocument();
    });

    fireEvent.change(select, { target: { value: 'behinderung' } });
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.getByLabelText(label)).not.toBeChecked();
    expect(readStreckenabo()).toBe("CHF 1'728");
    fireEvent.click(screen.getByLabelText(label));
    expect(readStreckenabo()).toBe("CHF 1'256");

    // The answer does not count for another group
    fireEvent.change(select, { target: { value: 'erwachsene' } });
    expect(readStreckenabo()).toBe("CHF 1'728");
  });

  test.each<[Language, string, string, string]>([
    ['en', '1 month', '2 months', 'Pass for 1 month: ≈ CHF'],
    ['de', '1 Monat', '2 Monate', 'Abo für 1 Monat: ≈ CHF'],
    ['fr', '1 mois', '2 mois', 'Abonnement pour 1 mois: ≈ CHF'],
    ['it', '1 mese', '2 mesi', 'Abbonamento per 1 mese: ≈ CHF'],
    ['rm', '1 mais', '2 mais', 'Abonnament per 1 mais: ≈ CHF']
  ])('should use the singular for one month in "%s"', (language, one, two, pass) => {
    const { container, t, readResults, setMonths, openCards } = renderIn(language);
    openCards();
    const readRoute = () => container.querySelector('.bg-green-100')!.textContent;

    setMonths('1');
    // The slider, the summary of the route, and the title and the price of the Streckenabo
    expect(screen.getByText(one)).toBeInTheDocument();
    expect(readRoute()).toMatch(new RegExp(`CHF 173 \\S+ ${one}$`));
    expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1 (${one})`);
    expect(readResults()).toContain(pass);

    setMonths('2');
    expect(screen.getByText(two)).toBeInTheDocument();
    expect(readRoute()).toMatch(new RegExp(`CHF 346 \\S+ ${two}$`));
    expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1 (${two})`);
    expect(readResults()).toContain(pass.replace(one, two));
  });

  test.each<[Language, string, string]>([
    ['en', '1 route already', '2 routes already'],
    ['de', '1 Strecke bereits', '2 Strecken bereits'],
    ['fr', '1 trajet déjà saisi avec', '2 trajets déjà saisis avec'],
    ['it', '1 tratta già inserita con', '2 tratte già inserite con'],
    ['rm', '1 rutta gia endatada cun', '2 ruttas gia endatadas cun']
  ])('should agree with the number of routes at Halbtax price in "%s"', (language, one, two) => {
    const { container, t, click } = renderIn(language);
    fireEvent.click(screen.getByLabelText(t('priceAlreadyHalbtax')));
    expect(container).toHaveTextContent(one);
    click('addRoute');
    fireEvent.click(screen.getAllByLabelText(t('priceAlreadyHalbtax'))[1]);
    expect(container).toHaveTextContent(two);
  });

  test.each<[Language, RegExp, RegExp]>([
    ['en', /\(full price, converted from the Half Fare Travelcard price\)/, /travel budget already entered.*Half Fare Travelcard prices are converted to full prices here/],
    ['de', /\(Vollpreis, aus dem Halbtax-Preis umgerechnet\)/, /Reisebudget bereits mit Halbtax-Rabatt eingegeben.*Halbtax-Preise sind hier in Vollpreise umgerechnet/],
    ['fr', /\(plein tarif, converti à partir du prix Demi-tarif\)/, /Budget .* déjà saisi avec réduction Demi-tarif.*prix Demi-tarif sont convertis ici en plein tarif/],
    ['it', /\(prezzo pieno, convertito dal prezzo Metà-prezzo\)/, /Budget .* già inserito con sconto Metà-prezzo.*prezzi Metà-prezzo sono convertiti qui in prezzi pieni/],
    ['rm', /\(pretsch cumplain, convertì dal pretsch da mesa taxa\)/, /Budget .* gia endatà cun reducziun da mesa taxa.*pretschs da mesa taxa èn convertids qua en pretschs cumplains/]
  ])('should tell that prices with a Halbtax are converted to full prices in "%s"', (language, route, total) => {
    const { container, t, click } = renderIn(language);
    fireEvent.click(screen.getByLabelText(t('priceAlreadyHalbtax')));
    expect(container).toHaveTextContent(route);
    click('additionalBudgetHelp');
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '500' } });
    fireEvent.click(screen.getByLabelText(t('additionalBudgetAlreadyHalbtax')));
    expect(container).toHaveTextContent(total);
    // CHF 2078.40 and CHF 500 with a Halbtax
    expect(container.textContent!.replace(/’/g, "'")).toContain(t('totalTravelCosts', { cost: "CHF 5'157" }));
  });

  test.each<[Language, RegExp]>([
    ['en', /^×2 can be too high here: CHF 2\.40 is the lowest reduced price .*Look up the round-trip price/],
    ['de', /^×2 kann hier zu viel ergeben: CHF 2\.40 ist der tiefste ermässigte Preis .*Hin- und Rückfahrt bei der SBB nachschlagen/],
    ['fr', /^×2 peut donner ici un prix trop élevé : CHF 2\.40 est le prix réduit le plus bas .*Consulter le prix de l'aller-retour/],
    ['it', /^×2 può dare qui un prezzo troppo alto: CHF 2\.40 è il prezzo ridotto più basso .*Consultare il prezzo di andata e ritorno/],
    ['rm', /^×2 po dar qua in pretsch memia aut: CHF 2\.40 è il pli bass pretsch reducì .*Tschertgar il pretsch per andar e turnar/]
  ])('should tell to look up the round trip for the lowest reduced price in "%s"', (language, hint) => {
    const { t, enter } = renderIn(language);
    fireEvent.click(screen.getByLabelText(t('priceAlreadyHalbtax')));
    enter('placeholderCost', '2.40');
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle(t('doublePriceTooltip')));
    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  test.each<Language>(['en', ...translated])('should show the sign of a warning about reduced prices only once in "%s"', language => {
    const { container, t } = renderIn(language);
    const readSigns = () => container.textContent!.match(/⚠️/g);
    expect(readSigns()).toBeNull();
    fireEvent.click(screen.getByLabelText(t('priceAlreadyHalbtax')));
    expect(readSigns()).toHaveLength(1);
    fireEvent.change(container.querySelector('select option[value="kind"]')!.parentElement!, { target: { value: 'kind' } });
    expect(readSigns()).toHaveLength(1);
  });

  test.each<Language>(['en', ...translated])('should show the annual Streckenabo from nine months on in "%s"', language => {
    const { t, readResults, setMonths, openCards } = renderIn(language);
    openCards();
    const annual = "≈ CHF 1'728";
    const readDetails = () => readResults().split('✓ ').pop();

    setMonths('8');
    expect(readResults()).toContain(`(8 ${t('months')})${t('estimate')}≈ CHF 1'536`);
    expect(readDetails()).toContain(t('monthlyPass', { cost: '≈ CHF 192' }) + t('annualPriceWouldBe', { cost: annual }));

    setMonths('10');
    expect(readResults()).toContain(`(10 ${t('months')})${t('estimate')}${annual}`);
    // The details end with the comparison, because Halbtax Plus costs less: 195 + 800 * 0.866
    const alternative = t('streckenaboAlternative', { option: t('halbtaxPlus', { credit: 1000 }), cost: 'CHF 995' });
    expect(readDetails()).toContain(
      t('streckenaboForMonths', { months: 10, cost: annual }) + t('annualSubscription') + alternative + t('streckenabosInfo')
    );

    setMonths('12');
    expect(readDetails()).toContain(
      t('streckenaboForMonths', { months: 12, cost: annual }) + t('annualPassPerMonth', { cost: '≈ CHF 144' }) + t('annualPrice', { cost: annual })
    );
  });

  test.each<[Language, string, string, string]>([
    ['en', 'Not cheaper than other options', 'Cheapest alternative for this route and duration: ', 'GA Travelcard with monthly payment (6 months)'],
    ['de', 'Nicht günstiger als andere Optionen', 'Günstigste Alternative für diese Strecke und Dauer: ', 'GA mit monatlicher Zahlung (6 Monate)'],
    ['fr', "Pas moins cher que d'autres options", 'Alternative la moins chère pour ce trajet et cette durée: ', 'AG avec paiement mensuel (6 mois)'],
    ['it', 'Non costa meno di altre opzioni', 'Alternativa più economica per questa tratta e durata: ', 'AG con pagamento mensile (6 mesi)'],
    ['rm', 'Betg pli bunmartgà che autras opziuns', 'Alternativa la pli bunmartgada per questa rutta e durada: ', 'AG cun pajament mensil (6 mais)']
  ])('should only call the Streckenabo worthwhile when nothing else costs less in "%s"', (language, badge, alternative, ga) => {
    const { t, readResults, enter, setMonths, openCards } = renderIn(language);
    openCards();
    // CHF 1728 for the pass, less than the tickets for CHF 2078, but Halbtax Plus costs CHF 1026
    expect(readResults()).toContain(badge);
    expect(readResults()).not.toContain(t('worthwhile'));
    expect(readResults()).toContain(`${alternative}${t('halbtaxPlus', { credit: 1000 })}, CHF 1'026`);

    enter('placeholderTrips', '5');
    expect(readResults()).toContain(t('worthwhile'));
    expect(readResults()).not.toContain(badge);
    expect(readResults()).not.toContain(alternative);

    // 6 * 365 for the GA, and CHF 2208 for the pass
    enter('placeholderTrips', '10');
    enter('placeholderCost', '66');
    setMonths('6');
    expect(readResults()).toContain(badge);
    expect(readResults()).toContain(`${alternative}${ga}, CHF 2'190`);
    expect(readResults()).not.toContain(t('worthwhile'));
  });

  test.each<[Language, string, string]>([
    ['en', "Annual price: ≈ CHF 1'728", "Annual price would be: ≈ CHF 1'728"],
    ['de', "Jahrespreis: ≈ CHF 1'728", "Jahrespreis wäre: ≈ CHF 1'728"],
    ['fr', "Prix annuel: ≈ CHF 1'728", "Le prix annuel serait: ≈ CHF 1'728"],
    ['it', "Prezzo annuale: ≈ CHF 1'728", "Il prezzo annuale sarebbe: ≈ CHF 1'728"],
    ['rm', "Pretsch annual: ≈ CHF 1'728", "Il pretsch annual fiss: ≈ CHF 1'728"]
  ])('should only say what the annual Streckenabo would cost when it is not charged in "%s"', (language, charged, comparison) => {
    const { readResults, setMonths, openCards } = renderIn(language);
    openCards();
    expect(readResults()).toContain(charged);
    expect(readResults()).not.toContain(comparison);
    setMonths('8');
    expect(readResults()).toContain(comparison);
    expect(readResults()).not.toContain(charged);
  });

  test.each<Language>(['en', ...translated])('should explain where the price of the Streckenabo comes from in "%s"', language => {
    const { t, readResults, enter, openCards } = renderIn(language);
    openCards();
    const secondClass = t('streckenabosRange', { min: '6.60', max: '152.00' });
    const firstClass = t('streckenabosRange', { min: '11.20', max: '260.00' });
    const expectNoEnglish = () => language !== 'en' && expect(readResults()).not.toMatch(ENGLISH);
    expect(t('streckenaboEstimateExplanation')).toMatch(/T601.*T650/);
    expect(t('streckenaboTariffExplanation')).toMatch(/T601.*T650/);

    // The tariff has no round trip for CHF 20 in 2nd class
    expect(readResults()).toContain(t('streckenabosInfo') + t('streckenaboEstimateExplanation') + t('streckenaboModularPass') + secondClass);
    expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1${t('estimate')}≈ CHF 1'728`);
    expect(readResults()).not.toContain(t('tariffPrice'));
    expectNoEnglish();

    // It has one for CHF 20 in 1st class: 11-12 km
    fireEvent.change(screen.getByDisplayValue(t('secondClass')), { target: { value: 'first' } });
    expect(readResults()).toContain(t('streckenabosInfo') + t('streckenaboTariffExplanation') + t('streckenaboAirports', { lookup: t('lookupPrice') }) + t('streckenaboModularPass') + firstClass);
    expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1${t('tariffPrice')}CHF 1'908`);
    expect(readResults()).not.toContain(t('streckenaboEstimateExplanation'));
    expect(readResults()).not.toContain('≈');
    expectNoEnglish();

    fireEvent.change(screen.getByDisplayValue(t('firstClass')), { target: { value: 'second' } });
    enter('placeholderCost', '20.40');
    expect(readResults()).toContain(t('streckenaboEstimateExplanation') + t('streckenaboModularPass') + secondClass);
  });

  test.each<[Language, string]>([
    ['en', 'Modular Travelcard'],
    ['de', 'Modul-Abo'],
    ['fr', 'abonnement modulable'],
    ['it', 'abbonamento modulare'],
    ['rm', 'abonnament modular']
  ])('should mention the Modul-Abo next to every Streckenabo in "%s"', (language, name) => {
    const { t, container, readResults, click, openCards } = renderIn(language);
    click('addRoute');
    openCards();
    expect(t('streckenaboModularPass')).toContain(name);
    // One card for each of the two routes, and the option with passes for them
    expect(readResults().split(t('streckenaboModularPass'))).toHaveLength(4);
    const cards = Array.from(container.querySelectorAll('button[aria-expanded="true"]'), card => card.parentElement!.textContent!);
    expect(cards.filter(card => card.includes(t('streckenaboModularPass')))).toEqual([expect.stringContaining(`${t('streckenabo')} (`)]);
  });

  test.each<Language>(['en', ...translated])('should use the price to Geneva airport for its station in "%s"', language => {
    const { t, readResults, enter, click, openCards } = renderIn(language);
    openCards();
    enter('placeholderCost', '122');
    enter('placeholderTrips', '5');
    const airports = t('streckenaboAirports', { lookup: t('lookupPrice') });
    expect(readResults()).toContain(`${t('tariffPrice')}CHF 5'049`);
    expect(readResults()).toContain(airports);
    expect(readResults()).not.toContain(t('streckenaboGenevaAirport'));

    click('lookupPrice');
    enter('placeholderFrom', 'Bern');
    enter('placeholderTo', 'Genève-Aéroport');
    expect(readResults()).toContain(`${t('tariffPrice')}CHF 4'869`);
    expect(readResults()).toContain(t('streckenaboGenevaAirport'));
    expect(readResults()).not.toContain(airports);

    // Also in the other direction, and with two passes for this ticket price in the card of the pass and of the option
    enter('placeholderFrom', 'geneva airport');
    enter('placeholderTo', 'Lausanne');
    enter('placeholderCost', '60');
    const twoPrices = t('streckenaboTwoPricesAirport', { lower: "CHF 2'880", higher: "CHF 2'952" });
    expect(readResults().split(twoPrices)).toHaveLength(3);
    expect(readResults()).not.toContain(t('streckenaboTwoPrices', {}).split('{')[0]);
    if (language !== 'en') {
      expect(readResults()).not.toMatch(ENGLISH);
    }

    // For Zurich airport the tariff does not say how many kilometres it is
    enter('placeholderFrom', 'Bern');
    enter('placeholderTo', 'Zürich Flughafen');
    enter('placeholderCost', '122');
    expect(readResults()).toContain(`${t('tariffPrice')}CHF 5'049`);
    expect(readResults()).toContain(airports);
  });

  test.each<Language>(['en', ...translated])('should show both prices of the Streckenabo for 5-8 km in "%s"', language => {
    const { t, readResults, enter, setMonths, openCards } = renderIn(language);
    openCards();
    enter('placeholderCost', '8');
    expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1${t('tariffPrice')}CHF 900`);
    expect(readResults()).toContain(
      t('streckenabosInfo') + t('streckenaboTwoPrices', { lower: 'CHF 765', higher: 'CHF 900' }) + t('streckenaboTariffExplanation')
    );
    // Two monthly passes
    setMonths('2');
    expect(readResults()).toContain(t('streckenaboTwoPrices', { lower: 'CHF 170', higher: 'CHF 200' }));
    if (language !== 'en') {
      expect(readResults()).not.toMatch(ENGLISH);
    }
    enter('placeholderCost', '9.60');
    expect(readResults()).not.toContain(t('streckenaboTwoPrices', {}).split('{')[0]);
  });

  test.each<[Language, string, string]>([
    ['en', 'GA Travelcard for 3 months (3 × 1-month GA Travelcard)', 'tickets for the time after that'],
    ['de', 'GA für 3 Monate (3 GA-Monatskarten)', 'Tickets für die Zeit danach'],
    ['fr', 'AG pour 3 mois (3 cartes mensuelles AG)', 'billets pour la période suivante'],
    ['it', 'AG per 3 mesi (3 carte mensili AG)', 'biglietti per il periodo successivo'],
    ['rm', 'AG per 3 mais (3 cartas mensilas AG)', 'biglietrs per il temp suenter']
  ])('should add tickets for a route that lasts longer than the GA in "%s"', (language, ga, tickets) => {
    const { container, t, readResults, openCards, click, setMonths } = renderIn(language);
    const enterFor = (index: number, key: string, value: string) =>
      fireEvent.change(screen.getAllByPlaceholderText(t(key))[index], { target: { value } });
    const setMonthsOf = (index: number, value: string) => fireEvent.change(screen.getAllByRole('slider')[index], { target: { value } });
    // A busy route for three months, and little travel all year
    setMonths('3');
    enterFor(0, 'placeholderTrips', '5');
    enterFor(0, 'placeholderCost', '200');
    click('addRoute');
    enterFor(1, 'placeholderTrips', '0.07');
    enterFor(1, 'placeholderCost', '100');
    click('additionalInfo');
    openCards();

    // 0.07 trips in each of 38.97 weeks at CHF 100
    const name = `${ga} + ${tickets} (CHF 273)`;
    const annual = t('annualPriceWouldBe', { cost: "CHF 4'095" });
    expect(readResults()).toContain(`${name}${t('bestOption')}CHF 1'668`);
    expect(readResults()).toContain(t('gaLaterTickets', { cost: 'CHF 273' }) + t('gaOneMonthInfo') + annual + t('gaRoutesStartTogether') + t('unlimitedTravel'));
    expect(readResults()).not.toContain(t('gaBudgetSpread'));
    if (language !== 'en') {
      expect(readResults()).not.toMatch(ENGLISH);
    }
    expect(container.querySelector('.fixed button')!.textContent).toContain(t('gaPlusTicketsShort', { ga: t('gaOneMonthsShort', { count: 3 }) }));

    // Nine twelfths of a yearly budget come on top
    click('additionalBudgetHelp');
    const setBudget = (value: string) => fireEvent.change(screen.getByPlaceholderText('0'), { target: { value } });
    setBudget('100');
    expect(readResults()).toContain(t('gaLaterTickets', { cost: 'CHF 348' }));
    expect(readResults()).toContain(annual + t('gaRoutesStartTogether') + t('gaBudgetSpread') + t('unlimitedTravel'));
    setBudget('');

    // The GA covers both routes when they last equally long, but still only if they start together
    setMonthsOf(1, '3');
    expect(readResults()).toContain(`${ga}${t('bestOption')}CHF 1'395`);
    expect(readResults()).toContain(annual + t('gaRoutesStartTogether') + t('unlimitedTravel'));
    setMonthsOf(0, '12');
    setMonthsOf(1, '12');
    expect(readResults()).not.toContain(t('gaRoutesStartTogether'));
  });

  test.each<Language>(['en', ...translated])('should only say what the annual GA would cost when it is not charged in "%s"', language => {
    const { t, readResults, setMonths, openCards } = renderIn(language);
    openCards();
    expect(readResults()).toContain(`CHF 4'095${t('annualSubscription')}`);
    expect(readResults()).not.toContain(t('annualPriceWouldBe', { cost: "CHF 4'095" }));
    setMonths('6');
    expect(readResults()).toContain(t('annualPriceWouldBe', { cost: "CHF 4'095" }));
  });

  test.each<[Language, string, string]>([
    ['en', 'Monthly pass: ≈ CHF 192', 'Annual pass spread over 12 months: ≈ CHF 144 per month'],
    ['de', 'Monatsabo: ≈ CHF 192', 'Jahresabo auf 12 Monate verteilt: ≈ CHF 144 pro Monat'],
    ['fr', 'Abonnement mensuel: ≈ CHF 192', 'Abonnement annuel réparti sur 12 mois: ≈ CHF 144 par mois'],
    ['it', 'Abbonamento mensile: ≈ CHF 192', 'Abbonamento annuale ripartito su 12 mesi: ≈ CHF 144 al mese'],
    ['rm', 'Abonnament mensil: ≈ CHF 192', 'Abonnament annual repartì sin 12 mais: ≈ CHF 144 per mais']
  ])('should tell a monthly Streckenabo from the average month of an annual one in "%s"', (language, monthlyPass, averageMonth) => {
    const { readResults, setMonths, openCards } = renderIn(language);
    openCards();

    // Real monthly passes
    [1, 6, 8].forEach(months => {
      setMonths(String(months));
      expect(readResults()).toContain(monthlyPass);
      expect(readResults()).not.toContain(averageMonth);
    });

    setMonths('12');
    expect(readResults()).toContain(averageMonth);
    expect(readResults()).not.toContain(monthlyPass.split(':')[0] + ':');

    // Longer than nine monthly passes, but not the whole year, so there is no average for it
    setMonths('10');
    expect(readResults()).not.toContain('CHF 192');
    expect(readResults()).not.toContain('CHF 144');
  });

  describe('Streckenabo together with another option', () => {
    /** With a second route that is too far for a Streckenabo */
    const renderTwoRoutes = (language: Language, cost: string) => {
      const app = renderIn(language);
      const { container, t } = app;
      app.enter('placeholderCost', cost);
      app.enter('placeholderTrips', '5');
      fireEvent.click(screen.getByRole('button', { name: new RegExp(t('addRoute')) }));
      const change = (key: string, value: string) => fireEvent.change(screen.getAllByPlaceholderText(t(key))[1], { target: { value } });
      change('placeholderCost', '200');
      const setTrips = (value: string) => change('placeholderTrips', value);
      setTrips('0.1');
      return { ...app, setTrips, readBar: () => container.querySelector('.fixed button')!.textContent!.replace(/’/g, "'") };
    };

    test.each<[Language, string, string]>([
      ['en', 'Point-to-Point Travelcard (Route 1) + Half Fare Travelcard + tickets', 'For all other travel: Half Fare Travelcard + tickets, CHF 715'],
      ['de', 'Streckenabo (Strecke 1) + Halbtax + Tickets', 'Für alle anderen Fahrten: Halbtax + Tickets, CHF 715'],
      ['fr', 'Abonnement de parcours (Trajet 1) + Demi-tarif + billets', 'Pour tous les autres trajets: Demi-tarif + billets, CHF 715'],
      ['it', 'Abbonamento di tratta (Tratta 1) + Metà-prezzo + biglietti', 'Per tutti gli altri viaggi: Metà-prezzo + biglietti, CHF 715'],
      ['rm', 'Abonnament da percurs (Rutta 1) + mesa taxa + biglietrs', 'Per tut ils auters viadis: mesa taxa + biglietrs, CHF 715']
    ])('should say what the option contains in "%s"', (language, name, rest) => {
      const { t, readResults, openCards, setTrips, click, readBar } = renderTwoRoutes(language, '23.20');
      openCards();
      // CHF 1854 for the pass, and CHF 519.60 of Halbtax tickets for CHF 1039.20
      expect(readResults()).toContain(`${t('bestOption')}${name}CHF 2'569−CHF 4'498 · −64%${t('streckenaboNetworkNote')}`);
      expect(readResults()).toContain(`${name}${t('bestOption')}CHF 2'569${t('purchaseRoutePass')}${t('route')} 1${t('annualSubscription')}: CHF 1'854${rest}`);
      expect(readBar()).toBe(`${t('bestOption')}${name.replace(/ \(.*?\)/, '')}CHF 2'569`);
      expect(readResults()).not.toContain(t('streckenaboTotalEstimate'));
      expect(readResults()).not.toContain('≈');

      // Full price tickets, and Halbtax Plus with the Halbtax that it needs
      setTrips('0.02');
      expect(readResults()).toContain(`${t('streckenabo')} (${t('route')} 1) + ${t('tickets')}CHF 2'062`);
      setTrips('0.25');
      const plus = `${t('halbtax')} + ${t('halbtaxPlus', { credit: 1000 })}`;
      expect(readResults()).toContain(`${t('streckenabo')} (${t('route')} 1) + ${plus}`);
      expect(readResults()).toContain(t('streckenaboOtherTravel', { option: plus, cost: "CHF 1'234" }));
      expect(readBar()).toContain(`${t('streckenabo')} + ${t('halbtaxPlus', { credit: 1000 })}CHF`);
      click('additionalInfo');
      if (language !== 'en') {
        expect(readResults()).not.toMatch(ENGLISH);
      }
    });

    test.each<Language>(['en', ...translated])('should never show an estimated price as a certain one in "%s"', language => {
      const { t, readResults, openCards, setTrips, click, readBar } = renderTwoRoutes(language, '20');
      setTrips('');
      openCards();
      click('additionalInfo');
      const name = `${t('streckenabo')} (${t('route')} 1)`;
      const label = `${t('bestOption')} (${t('estimate')})`;
      // CHF 5196 of tickets
      expect(readResults()).toContain(`${label}${name}≈ CHF 1'728≈ −CHF 3'468 · −67%${t('streckenaboTotalEstimate')}${t('streckenaboNetworkNote')}`);
      expect(readResults()).toContain(`${name}${t('bestOption')}${t('estimate')}≈ CHF 1'728`);
      expect(readResults()).toContain(`${t('annualSubscription')}: ≈ CHF 1'728${t('streckenaboTotalEstimate')}`);
      expect(readResults()).toContain(`${t('bestOptionLabel', { option: name })}≈ CHF 1'728`);
      expect(readResults()).toContain(`≈ ${t('percentageSaved', { percent: 67 })}`);
      expect(readResults()).toContain(t('savedAmount', { amount: "≈ CHF 3'468" }));
      expect(readResults()).toContain(t('saveAnnually', { amount: "≈ CHF 3'468" }));
      expect(readResults()).toContain(t('savedMonthly', { amount: '≈ CHF 289' }));
      expect(readResults()).toContain(t('supportBody', { amount: "≈ CHF 3'468" }));
      expect(readBar()).toBe(`${label}${t('streckenabo')}≈ CHF 1'728`);
      // The difference to the price without a subscription is as uncertain
      expect(readResults()).toContain(`≈ ${t('moreExpensive', { cost: "CHF 3'468" })}`);
      if (language !== 'en') {
        expect(readResults()).not.toMatch(ENGLISH);
      }
    });

    test.each<[Language, string, RegExp]>([
      ['en', 'National tariff', /within a regional fare network/],
      ['de', 'Nationaler Tarif', /innerhalb eines Tarifverbunds/],
      ['fr', 'Tarif national', /à l'intérieur d'une communauté tarifaire/],
      ['it', 'Tariffa nazionale', /all'interno di una comunità tariffale/],
      ['rm', 'Tariffa naziunala', /entaifer ina communitad tariffara/]
    ])('should say without opening a card that a fare network has no Streckenabo in "%s"', (language, label, network) => {
      const { t, readResults, setTrips } = renderTwoRoutes(language, '23.20');
      expect(t('streckenaboNetworkNote')).toMatch(network);
      expect(readResults().split(t('streckenaboNetworkNote'))).toHaveLength(2);
      expect(readResults()).toContain(`${t('streckenabo')} - ${t('route')} 1${label}CHF 1'854`);
      if (language !== 'en') {
        expect(readResults()).not.toMatch(ENGLISH);
      }
      setTrips('3'); // The GA covers both routes
      expect(readResults()).not.toContain(t('streckenaboNetworkNote'));
    });

    test.each<[Language, string, string]>([
      ['en', 'Purchase this route pass', 'Purchase these route passes'],
      ['de', 'Dieses Streckenabo kaufen', 'Diese Streckenabos kaufen'],
      ['fr', 'Acheter cet abonnement de parcours', 'Acheter ces abonnements de parcours'],
      ['it', 'Acquista questo abbonamento di tratta', 'Acquista questi abbonamenti di tratta'],
      ['rm', 'Cumprar quest abonnament da percurs', 'Cumprar quests abonnamaints da percurs']
    ])('should offer one or several passes on the button in "%s"', (language, one, several) => {
      const { t, enter, click, openCards } = renderIn(language);
      const change = (key: string, value: string) => fireEvent.change(screen.getAllByPlaceholderText(t(key))[1], { target: { value } });
      const countLinks = (name: string) => screen.queryAllByRole('link', { name }).length;
      enter('placeholderCost', '14.80');
      enter('placeholderTrips', '14');
      openCards();
      expect([countLinks(one), countLinks(several)]).toEqual([2, 0]); // The option, and the pass on its own

      click('addRoute');
      change('placeholderCost', '8');
      change('placeholderTrips', '14');
      // The open cards are the option with both passes, and the first pass on its own
      expect([countLinks(one), countLinks(several)]).toEqual([1, 1]);
      screen.getAllByRole('link', { name: several }).forEach(link => expect(link).toHaveAttribute('href', expect.stringContaining('sbb.ch')));
    });

    test.each<Language>(['en', ...translated])('should name every route with a pass in "%s"', language => {
      const { t, readResults, openCards, click } = renderIn(language);
      const change = (key: string, index: number, value: string) =>
        fireEvent.change(screen.getAllByPlaceholderText(t(key))[index], { target: { value } });
      click('lookupPrice');
      change('placeholderFrom', 0, 'Sion');
      change('placeholderTo', 0, 'Sierre');
      click('addRoute');
      ['14.80', '8'].forEach((cost, index) => {
        change('placeholderCost', index, cost);
        change('placeholderTrips', index, '14');
        fireEvent.change(screen.getAllByRole('slider')[index], { target: { value: index === 0 ? '1' : '3' } });
      });
      openCards();
      const name = `${t('streckenabos')} (${t('routeFromTo', { from: 'Sion', to: 'Sierre' })}, ${t('route')} 2)`;
      expect(readResults()).toContain(`${t('bestOption')}${name}CHF 456`);
      expect(readResults()).toContain(
        `${t('routeFromTo', { from: 'Sion', to: 'Sierre' })}${t('monthlyPass', { cost: 'CHF 156' })}`
        + `${t('route')} 2${t('monthlyPass', { cost: 'CHF 100' })} × 3 ${t('months')} = CHF 300${t('streckenaboTwoPrices', { lower: 'CHF 255', higher: 'CHF 300' })}`
      );
    });

    test.each<Language>(['en', ...translated])('should say that a pass only pays off for the route alone in "%s"', language => {
      const { t, readResults, openCards, setTrips } = renderTwoRoutes(language, '23.20');
      openCards();
      setTrips('3'); // The GA covers both routes
      expect(readResults()).toContain(
        `${t('annualPrice', { cost: "CHF 1'854" })}${t('streckenaboBestForRouteOnly', { option: t('ga'), cost: "CHF 4'095" })}${t('streckenabosInfo')}`
      );
      expect(readResults()).toContain(t('notWorthwhile'));
      expect(readResults()).not.toContain(t('worthwhile'));
    });
  });

  describe('Links to SBB', () => {
    const german = [
      'https://www.sbb.ch/de/billette-angebote/abos/halbtax.html',
      'https://www.sbb.ch/de/angebote/halbtax-plus',
      'https://www.sbb.ch/de/billette-angebote/abos/ga/ga-preise.html',
      'https://www.sbb.ch/de/billette-angebote/abos/strecken-verbund-abo/streckenabonnemente.html'
    ];
    /** Links on the cards of the Halbtax, Halbtax Plus, the GA and the Streckenabo */
    const purchaseLinks: [Language, string[]][] = [
      ['en', [
        'https://www.sbb.ch/en/offers/half-fare-travelcard',
        'https://www.sbb.ch/en/offers/half-fare-travelcard-plus',
        'https://www.sbb.ch/en/offers/ga-travelcard',
        'https://www.sbb.ch/en/offers/point-to-point-travelcard'
      ]],
      ['de', german],
      ['fr', [
        'https://www.sbb.ch/fr/offres/demi-tarif',
        'https://www.sbb.ch/fr/offres/demi-tarif-plus',
        'https://www.sbb.ch/fr/offres/ag',
        'https://www.sbb.ch/fr/offres/abonnement-parcours'
      ]],
      ['it', [
        'https://www.sbb.ch/it/offerte/meta-prezzo',
        'https://www.sbb.ch/it/offerte/meta-prezzo-plus',
        'https://www.sbb.ch/it/offerte/ag',
        'https://www.sbb.ch/it/offerte/abbonamento-percorso'
      ]],
      // SBB has no site in Romansh
      ['rm', german]
    ];
    const readLinks = (container: HTMLElement) =>
      Array.from(new Set(Array.from(container.querySelectorAll<HTMLAnchorElement>('[data-results-section] a[href*="sbb.ch"]')).map(link => link.href)));

    test.each(purchaseLinks)('should open the purchase pages in "%s"', (language, links) => {
      const { container, openCards } = renderIn(language);
      openCards();
      expect(readLinks(container)).toEqual(links);
    });

    test.each<[Language, string]>([
      ['en', 'https://www.sbb.ch/en/offers/ga-1-month'],
      ['de', 'https://www.sbb.ch/de/angebote/ga-monatskarte'],
      ['fr', 'https://www.sbb.ch/fr/offres/carte-mensuelle-ag'],
      ['it', 'https://www.sbb.ch/it/offerte/carta-mensile-ag'],
      ['rm', 'https://www.sbb.ch/de/angebote/ga-monatskarte']
    ])('should open the page of the GA for one month in "%s"', (language, link) => {
      const { container, openCards, setMonths } = renderIn(language);
      const links = purchaseLinks.find(([other]) => other === language)![1];
      openCards();
      setMonths('3');
      expect(readLinks(container)).toEqual(links.map((other, index) => index === 2 ? link : other));
      setMonths('6');
      expect(readLinks(container)).toEqual(links);
    });

    test('should follow the language while the cards are open', () => {
      const { container, openCards } = renderIn('de');
      openCards();
      expect(readLinks(container)).toEqual(german);
      fireEvent.change(screen.getByRole('combobox', { name: translations.de.selectLanguage }), { target: { value: 'fr' } });
      expect(readLinks(container)).toEqual(purchaseLinks[2][1]);
    });

    test('should keep stored purchase links in every language', () => {
      const stored = { ga: 'https://www.sbb.ch/stored' };
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(stored), setItem: () => undefined });
      const { container, openCards } = renderIn('fr');
      openCards();
      expect(readLinks(container)).toEqual(purchaseLinks[2][1].map((link, index) => index === 2 ? stored.ga : link));
    });

    test('should open only German pages in Romansh', () => {
      const { container, t, openCards } = renderIn('rm');
      openCards();
      const readAllLinks = () => Array.from(container.querySelectorAll('a'))
        .map(link => link.href)
        .filter(href => /\b(sbb|cff|ffs)\.ch/.test(href));

      // The cards, two of them for the Streckenabo, and the disclaimer
      expect(readAllLinks()).toHaveLength(8);
      expect(readAllLinks().filter(href => !href.startsWith('https://www.sbb.ch/de'))).toEqual([]);

      // The two links in the instructions, and the disclaimer
      fireEvent.click(screen.getByRole('tab', { name: t('pdfInput') }));
      expect(screen.getByRole('link', { name: 'SBB.ch' })).toHaveAttribute('href', 'https://www.sbb.ch/de');
      expect(container).toHaveTextContent(t('pdfStep1'));
      expect(container).not.toHaveTextContent('VFF.ch');
      expect(readAllLinks().filter(href => !href.startsWith('https://www.sbb.ch/de'))).toEqual([]);
    });

    test.each<[Language, string]>([
      ['en', 'https://www.sbb.ch/en/profile/orders'],
      ['de', 'https://www.sbb.ch/de/profil/bestellungen'],
      ['fr', 'https://www.sbb.ch/fr/profil/ordres'],
      ['it', 'https://www.sbb.ch/it/profilo/ordini'],
      ['rm', 'https://www.sbb.ch/de/profil/bestellungen']
    ])('should open the order history for "%s"', (language, link) => {
      const { t } = renderIn(language);
      fireEvent.click(screen.getByRole('tab', { name: t('pdfInput') }));
      expect(screen.getByRole('link', { name: t('pdfSbbLink') })).toHaveAttribute('href', link);
    });

    test.each<[Language, string, string]>([
      ['en', 'More about the Junior Travelcard on SBB', 'https://www.sbb.ch/en/offers/junior-travelcard'],
      ['de', 'Mehr zur Junior-Karte bei der SBB', 'https://www.sbb.ch/de/hilfe-und-kontakt/produkte-services/abos/weitere-abos/junior-karte.html'],
      ['fr', 'En savoir plus sur la carte Junior auprès des CFF', 'https://www.sbb.ch/fr/aide-et-contact/produits-services/abonnements/plus-dabonnements/carte-junior.html'],
      ['it', 'Maggiori informazioni sulla carta Junior presso le FFS', 'https://www.sbb.ch/it/aiuto-e-contatto/prodotti-servizi/abbonamenti/altri-abbonamenti/carta-junior.html'],
      ['rm', 'Dapli davart la carta Junior tar la VFF', 'https://www.sbb.ch/de/hilfe-und-kontakt/produkte-services/abos/weitere-abos/junior-karte.html']
    ])('should open the page about the Junior-Karte for children in "%s"', (language, name, link) => {
      const { container } = renderIn(language);
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
      fireEvent.change(container.querySelector('select option[value="kind"]')!.parentElement!, { target: { value: 'kind' } });
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', link);
    });

    test.each<[Language, string, string, string]>([
      ['en', '1. Log in to SBB.ch', 'SBB.ch', 'https://www.sbb.ch/en'],
      ['de', '1. Loggen Sie sich auf SBB.ch ein', 'SBB.ch', 'https://www.sbb.ch/de'],
      ['fr', '1. Connectez-vous sur CFF.ch', 'CFF.ch', 'https://www.sbb.ch/fr'],
      ['it', '1. Accedere a FFS.ch', 'FFS.ch', 'https://www.sbb.ch/it'],
      ['rm', "1. S'annunziar sin SBB.ch", 'SBB.ch', 'https://www.sbb.ch/de']
    ])('should show all steps of the instructions with a link to the login in "%s"', (language, firstStep, site, link) => {
      const { t } = renderIn(language);
      fireEvent.click(screen.getByRole('tab', { name: t('pdfInput') }));
      const login = screen.getByRole('link', { name: site });
      expect(login).toHaveAttribute('href', link);
      expect(Array.from(login.parentElement!.parentElement!.children, step => step.textContent))
        .toEqual([firstStep, t('pdfStep2'), t('pdfStep3'), t('pdfStep4'), t('pdfStep5')]);
    });

    test.each<Language>(['en', ...translated])('should take the first step of the instructions from the translations in "%s"', language => {
      const original = translations[language].pdfStep1;
      translations[language].pdfStep1 = 'Before Example.ch after';
      try {
        const { container, t } = renderIn(language);
        fireEvent.click(screen.getByRole('tab', { name: t('pdfInput') }));
        expect(screen.getByRole('link', { name: 'Example.ch' }).parentElement).toHaveTextContent(/^Before Example\.ch after$/);
        expect(container).not.toHaveTextContent(original);
      } finally {
        translations[language].pdfStep1 = original;
      }
    });

    const lookUpPrice = (language: Language, from: string, to: string): string => {
      const open = vi.fn();
      vi.stubGlobal('open', open);
      const { enter, click } = renderIn(language);
      click('lookupPrice');
      enter('placeholderFrom', from);
      enter('placeholderTo', to);
      click('checkPrice');
      return open.mock.calls[0][0];
    };

    test.each<[Language, string]>([
      ['en', 'en'], ['de', 'de'], ['fr', 'fr'], ['it', 'it'], ['rm', 'de']
    ])('should look up the price for "%s" on the page in "%s"', (language, page) => {
      const url = new URL(lookUpPrice(language, 'Bern', 'Thun'));
      expect(url.origin + url.pathname).toBe(`https://www.sbb.ch/${page}`);
      expect(url.searchParams.get('stops')).toBe('Bern~Thun');
      expect(url.searchParams.get('day')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(url.searchParams.get('time')).toBe('12_00');
      expect(url.searchParams.get('moment')).toBe('dep');
      // Without this, SBB shows prices with Halbtax
      expect(url.searchParams.get('reduction')).toBe('none');
    });

    test('should encode the names of the stations', () => {
      expect(lookUpPrice('de', ' Zürich HB', 'St. Gallen ')).toContain('?stops=Z%C3%BCrich%20HB~St.%20Gallen&day=');
      expect(lookUpPrice('fr', 'Genève', 'Biel/Bienne')).toContain('?stops=Gen%C3%A8ve~Biel%2FBienne&day=');
    });

    test('should leave out the characters that separate the stations for SBB', () => {
      expect(new URL(lookUpPrice('de', 'Bern_Bahnhof', 'Thun~')).searchParams.get('stops')).toBe('Bern Bahnhof~Thun');
    });
  });

  test('should name new routes in the current language and keep names from the user', () => {
    const { container } = renderIn('de');
    const setLanguage = (value: Language) => fireEvent.change(screen.getByRole('combobox', { name: /Sprache|langue/ }), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: translations.de.addRoute }));
    expect(screen.getByDisplayValue('Strecke 1')).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('Strecke 2'), { target: { value: 'Arbeit' } });

    setLanguage('fr');
    expect(screen.getByDisplayValue('Trajet 1')).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('Trajet 1'), { target: { value: '' } });
    expect(screen.getByDisplayValue('Arbeit')).toBeInTheDocument();
    // An emptied name stays empty in the field, and the summary falls back to the number
    expect(screen.getByPlaceholderText('Trajet 1')).toHaveValue('');
    expect(container).toHaveTextContent('Trajet 1: CHF');
  });

  test.each(translated)('should cover the PDF upload in "%s"', async language => {
    const { container, t } = renderIn(language);
    fireEvent.click(screen.getByRole('tab', { name: t('pdfInput') }));
    const upload = (...pages: string[][]) => {
      mocks.pages = pages;
      const file = new File(['%PDF-'], 'sbb.pdf', { type: 'application/pdf' });
      fireEvent.change(container.querySelector('#pdf-upload')!, { target: { files: [file] } });
    };
    const findError = async (key: string) => {
      const message = await screen.findByText(new RegExp(t(key).replace(/[.?]/g, '\\$&')));
      expect(message).toHaveTextContent(`❌ ${t('pdfError', { error: t(key) })}`);
      expect(message.parentElement).toHaveTextContent(t('pdfErrorHelp'));
      expect(message.parentElement!.textContent).not.toMatch(ENGLISH);
    };

    upload();
    expect(screen.getByText(t('pdfProcessing'))).toBeInTheDocument();
    expect(screen.getByTitle(t('pdfClear'))).toBeInTheDocument();
    await findError('pdfErrorUnreadable');

    upload(['Hello world']);
    await findError('pdfErrorNoEntries');

    upload(['Halbtax', '195.00 CHF']);
    await findError('pdfErrorNoTickets');

    upload(['Zürich HB - Bern', '51.00 CHF']);
    expect(await screen.findByText(new RegExp(t('pdfExtractedTotal')))).toHaveTextContent('CHF 51');
  });

  describe('just after midnight in Switzerland', () => {
    beforeEach(() => {
      vi.stubEnv('TZ', 'Europe/Zurich');
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T00:30:00+01:00') });
      mocks.save.mockReset();
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    });

    test('should look up the price for the next day', () => {
      const open = vi.fn();
      vi.stubGlobal('open', open);
      const { enter, click } = renderIn('de');
      click('lookupPrice');
      enter('placeholderFrom', 'Bern');
      enter('placeholderTo', 'Thun');
      click('checkPrice');
      expect(new URL(open.mock.calls[0][0]).searchParams.get('day')).toBe('2026-12-24');
    });

    test('should name the exported file after the current day', async () => {
      const { click } = renderIn('de');
      click('exportPdf');
      await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledWith('SBB_Abo-Vergleich_2026-12-23.pdf'), { timeout: 3000 });
    });
  });

  test('should name the exported file in the current language', async () => {
    const { click } = renderIn('de');
    click('exportPdf');
    await vi.waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.stringMatching(/^SBB_Abo-Vergleich_\d{4}-\d{2}-\d{2}\.pdf$/)), { timeout: 3000 });
  });
});
