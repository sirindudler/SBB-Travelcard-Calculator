import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from './App';
import { Language, translations } from './translations';
import { getColorScheme, routeColorSchemes } from './utils/colorSchemes';

// The PDF library needs browser features that jsdom does not have
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {} }));

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const text = translations.en;

const renderApp = () => {
  const { container } = render(<MemoryRouter><App /></MemoryRouter>);
  const section = container.querySelector<HTMLElement>('[data-results-section]')!;
  // The thousands separator depends on the ICU version
  const read = (element: Element | null) => element?.textContent?.replace('’', "'");
  return {
    container,
    readResults: () => read(section),
    readOptions: () => Array.from(section.querySelectorAll('button[aria-expanded] .tabular')).map(price => [
      read(price.closest('button')!.querySelector('h3 span')),
      read(price)
    ])
  };
};

const openAdditionalInfo = () =>
  fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalInfo) }));

const enterDirectAmount = (value: string) => {
  fireEvent.click(screen.getByRole('tab', { name: text.directInput }));
  fireEvent.change(screen.getByPlaceholderText(text.placeholderYearly), { target: { value } });
};

describe('Calculator results', () => {
  test('should show the calculated options for the default route', () => {
    const { readOptions } = renderApp();
    // Two round trips a week for CHF 20. No ticket of the tariff has this price, so the one of the pass is an estimate
    expect(readOptions()).toEqual([
      [text.noSubscription, "CHF 2'078"],
      [text.halbtaxOnly, "CHF 1'234"],
      [text.halbtaxPlus.replace('{credit}', '1000'), "CHF 1'034"],
      [text.halbtaxPlus.replace('{credit}', '2000'), "CHF 1'234"],
      [text.halbtaxPlus.replace('{credit}', '3000'), "CHF 1'234"],
      [text.ga, "CHF 4'095"],
      [`${text.streckenabo} (Route 1)`, "≈ CHF 1'728"]
    ]);
  });

  test.each(['', '0'])('should show no savings and no NaN for the direct amount "%s"', value => {
    const { container, readResults } = renderApp();
    openAdditionalInfo();
    enterDirectAmount(value);
    expect(readResults()).toContain(text.percentageSaved.replace('{percent}', '0'));
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.getFreeHalbtax));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  test('should recalculate when the age group, the travel and the input mode change', () => {
    const { readOptions } = renderApp();
    fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'jugend' } });
    fireEvent.click(screen.getByLabelText(text.ganightCheckbox));
    expect(readOptions()).toContainEqual([text.ganight, 'CHF 99']);

    fireEvent.click(screen.getByRole('tab', { name: text.directInput }));
    expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'500"]);
    expect(readOptions()).toHaveLength(6);
  });

  test('should let a free Halbtax pay off from CHF 0', () => {
    const { readResults } = renderApp();
    openAdditionalInfo();
    expect(readResults()).toContain(`${text.breakEvenPoints}${text.halbtaxLabel}CHF 390`);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.getFreeHalbtax));
    expect(readResults()).toContain(`${text.breakEvenPoints}${text.halbtaxLabel}CHF 0`);
    expect(readResults()).not.toContain('Infinity');
  });

  test.each<[string, string, string, string]>([
    ['the Halbtax and all Halbtax Plus packages cost the same', '1', '10', text.halbtaxOnly],
    ['there are no costs', '', '20', text.noSubscription],
    ['one option is the cheapest', '2', '20', text.halbtaxPlus.replace('{credit}', '1000')]
  ])('should mark exactly one best option when %s', (_, trips, cost, best) => {
    const { container, readResults } = renderApp();
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: trips } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: cost } });

    const titles = Array.from(container.querySelectorAll('button[aria-expanded] h3'));
    expect(titles.filter(title => title.textContent!.includes(text.bestOption)).map(title => title.textContent)).toEqual([best + text.bestOption]);
    expect(Array.from(container.querySelectorAll('.border-emerald-300')).map(card => card.querySelector('h3')!.textContent)).toEqual([best + text.bestOption]);
    expect(readResults()).toContain(`${text.bestOption}${best}CHF`);
  });

  test('should show the Streckenabo for young people in 2nd class only', () => {
    const { readResults } = renderApp();
    const title = `${text.streckenabo} - ${text.route} 1`;
    expect(readResults()).toContain(`${title}${text.estimate}≈ CHF 1'728`);
    fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'jugend' } });
    expect(readResults()).toContain(`${title}${text.estimate}≈ CHF 1'256`);
    fireEvent.change(screen.getByDisplayValue(text.secondClass), { target: { value: 'first' } });
    // The 1st class pass for adults, for the 11-12 km of a 1st class ticket for CHF 20
    expect(readResults()).toContain(`${title}${text.tariffPrice}CHF 1'908`);
  });

  describe('for travellers with disabilities under 25', () => {
    const renderForDisability = () => {
      const app = renderApp();
      fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'behinderung' } });
      app.container.querySelectorAll('[data-results-section] button[aria-expanded="false"]').forEach(card => fireEvent.click(card));
      return { ...app, chooseUnder25: () => fireEvent.click(screen.getByLabelText(text.disabilityUnder25)) };
    };

    test('should show the Halbtax price for young people', () => {
      const { readOptions, readResults, chooseUnder25 } = renderForDisability();
      expect(readOptions()).toContainEqual([text.halbtaxOnly, "CHF 1'234"]);
      expect(readResults()?.split(`${text.halbtaxLabel} CHF 195`)).toHaveLength(5); // The Halbtax and three packages
      chooseUnder25();
      expect(readOptions()).toContainEqual([text.halbtaxOnly, "CHF 1'159"]);
      expect(readResults()?.split(`${text.halbtaxLabel} CHF 120`)).toHaveLength(5);
      expect(readResults()).not.toContain(`${text.halbtaxLabel} CHF 195`);
      expect(readOptions()).toContainEqual([text.ga, "CHF 2'725"]);
    });

    test('should offer the GA Night', () => {
      const { readOptions, chooseUnder25 } = renderForDisability();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      expect(screen.queryByLabelText(text.ganightCheckbox)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(text.additionalBudgetGANight)).not.toBeInTheDocument();
      chooseUnder25();
      expect(screen.getByLabelText(text.additionalBudgetGANight)).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText(text.ganightCheckbox));
      expect(readOptions()).toContainEqual([text.ganight, 'CHF 99']);
      chooseUnder25(); // No longer
      expect(readOptions()).not.toContainEqual([text.ganight, 'CHF 99']);
    });

    test('should show the Halbtax Plus packages for young people', () => {
      const { readOptions, readResults, chooseUnder25 } = renderForDisability();
      const package1000 = text.halbtaxPlus.replace('{credit}', '1000');
      expect(readResults()).toContain(`${package1000}: CHF 800`);
      chooseUnder25();
      expect(readResults()).toContain(`${package1000}: CHF 600`);
      expect(readOptions()).toContainEqual([package1000, 'CHF 759']); // 120 + 600 + CHF 39.20 of the deposit of a top-up
    });
  });

  describe('Travel costs next to the routes', () => {
    const renderWithTotal = () => {
      const app = renderApp();
      const readText = () => app.container.textContent!.replace(/’/g, "'");
      return {
        ...app,
        chooseChild: () => fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'kind' } }),
        expectCosts: (route: string, total: string) => {
          expect(readText()).toContain(text.routeNamedCost.replace('{name}', `${text.route} 1`).replace('{months}', '12').replace('{cost}', route));
          expect(readText()).toContain(text.totalTravelCosts.replace('{cost}', total));
        }
      };
    };

    test('should show what a child pays, like the option without a subscription', () => {
      const { readOptions, chooseChild, expectCosts } = renderWithTotal();
      expectCosts("CHF 2'078", "CHF 2'078");
      chooseChild();
      expectCosts("CHF 1'039", "CHF 1'039");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 1'039"]);

      // The price is already halved, so it counts as entered
      fireEvent.click(screen.getByLabelText(text.alreadyChildPrices));
      expectCosts("CHF 2'078", "CHF 2'078");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'078"]);
    });

    test('should add up routes and a budget of a child at different prices', () => {
      const { readOptions, chooseChild, expectCosts } = renderWithTotal();
      chooseChild();
      fireEvent.click(screen.getByRole('button', { name: text.addRoute })); // One round trip a week for CHF 20
      fireEvent.click(screen.getAllByLabelText(text.alreadyChildPrices)[1]);
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '500' } });
      // 2078.40 / 2 + 1039.20 + 500 / 2
      expectCosts("CHF 1'039", "CHF 2'328");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'328"]);

      fireEvent.click(screen.getAllByLabelText(text.alreadyChildPrices)[2]);
      expectCosts("CHF 1'039", "CHF 2'578");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'578"]);
    });

    test('should show the full price for everyone else, like the option without a subscription', () => {
      const { container, readOptions, expectCosts } = renderWithTotal();
      expect(container).not.toHaveTextContent(text.halbtaxPricesConverted);
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      // Two round trips a week for CHF 20 with a Halbtax cost CHF 40 without one
      expectCosts("CHF 4'157", "CHF 4'157");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 4'157"]);
      expect(container).toHaveTextContent(`12 months✨ ${text.alreadyHalbtaxPrice}`);
      expect(container).toHaveTextContent(`1 route already entered with Half Fare Travelcard price${text.halbtaxPricesConverted}`);
    });

    test('should convert a price below twice the lowest one like the results', () => {
      const { readOptions, expectCosts } = renderWithTotal();
      fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '3.40' } });
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      expectCosts('CHF 686', 'CHF 686'); // CHF 6.60 for 103.92 round trips, and not CHF 6.80
      expect(readOptions()[0]).toEqual([text.noSubscription, 'CHF 686']);
    });

    test('should convert a budget at Halbtax price and say so', () => {
      const { container, readOptions, expectCosts } = renderWithTotal();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      fireEvent.click(screen.getByLabelText(text.additionalBudgetAlreadyHalbtax));
      expect(container).not.toHaveTextContent(text.halbtaxPricesConverted); // There is no budget yet
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '500' } });
      expectCosts("CHF 2'078", "CHF 3'078");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 3'078"]);
      expect(container).toHaveTextContent(`${text.budgetWithHalbtax}${text.halbtaxPricesConverted}`);
      expect(container).not.toHaveTextContent('1 route already entered');

      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      expectCosts("CHF 4'157", "CHF 5'157");
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 5'157"]);
      expect(container).toHaveTextContent(
        `⚠️1 route already entered with Half Fare Travelcard price${text.budgetWithHalbtax}${text.halbtaxPricesConverted}`
      );
    });

    test('should not say that the prices of a child were converted', () => {
      const { container, chooseChild } = renderWithTotal();
      chooseChild();
      fireEvent.click(screen.getByLabelText(text.alreadyChildPrices));
      expect(container).toHaveTextContent('1 route already entered with child price');
      expect(container).not.toHaveTextContent(text.halbtaxPricesConverted);
    });

    test('should show the full price in the results of the other input modes as well', () => {
      const { readResults, readOptions } = renderWithTotal();
      enterDirectAmount('1000');
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      expect(readResults()).toContain(text.costComparison.replace('{cost}', "CHF 2'000"));
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'000"]);
    });
  });

  test('should name the monthly GA and show its billed months', () => {
    const { readOptions } = renderApp();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '7' } });
    expect(readOptions()).toContainEqual(['GA Travelcard with monthly payment (7 months)', "CHF 2'555"]);
  });

  test.each<[Language, string, string]>([
    ['en', '1-month GA Travelcard', 'GA Travelcard for 3 months (3 × 1-month GA Travelcard)'],
    ['de', 'GA-Monatskarte', 'GA für 3 Monate (3 GA-Monatskarten)'],
    ['fr', 'Carte mensuelle AG', 'AG pour 3 mois (3 cartes mensuelles AG)'],
    ['it', 'Carta mensile AG', 'AG per 3 mesi (3 carte mensili AG)'],
    ['rm', 'Carta mensila AG', 'AG per 3 mais (3 cartas mensilas AG)']
  ])('should name GAs for one month in "%s"', (language, one, three) => {
    const { readOptions, readResults } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByDisplayValue('English'), { target: { value: language } });
    fireEvent.change(screen.getByRole('slider'), { target: { value: '1' } });
    expect(readOptions()).toContainEqual([one, 'CHF 465']);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
    expect(readOptions()).toContainEqual([three, "CHF 1'395"]);
    expect(readResults()).toContain(`${three}:CHF 1'395${translations[language].yourCostsLabel}`);
    expect(readResults()).not.toContain(`${translations[language].gaLabel}CHF`);
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should name the billed months of the monthly GA in the break-even view in "%s"', language => {
    const { readResults, readOptions } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByDisplayValue('English'), { target: { value: language } });
    const { gaLabel, gaMonthlyPayment, yourCostsLabel } = translations[language];
    expect(readResults()).toContain(`${gaLabel}CHF 4'095${yourCostsLabel}`);

    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    const name = gaMonthlyPayment.replace('{months}', '6');
    expect(readOptions()).toContainEqual([name, "CHF 2'190"]);
    expect(readResults()).toContain(`${name}:CHF 2'190${yourCostsLabel}`);
    expect(readResults()).not.toContain(`${gaLabel}CHF`);
  });

  test('should show the tickets that a monthly GA needs for a yearly budget', () => {
    const { container, readResults, readOptions } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    // Too far for a Streckenabo
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '3' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '100' } });

    const name = 'GA Travelcard with monthly payment (6 months) + tickets for the time after that (CHF 50)';
    expect(readOptions()).toContainEqual([name, "CHF 2'240"]);
    expect(readResults()).toContain(`${text.bestOption}${name}CHF 2'240`);
    expect(readResults()).toContain(`${name}:CHF 2'240${text.yourCostsLabel}`);
    expect(readResults()).toContain(`${text.bestOptionLabel.replace('{option}', name)}CHF 2'240`);

    const card = Array.from(container.querySelectorAll('button[aria-expanded]')).find(button => button.querySelector('h3')?.textContent?.includes(name))!;
    fireEvent.click(card);
    expect(readResults()).toContain(`CHF 365 × 6 months${text.gaLaterTickets.replace('{cost}', 'CHF 50')}`);
  });

  test('should show the tickets next to GAs for one month', () => {
    const { container, readResults, readOptions } = renderApp();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '5' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '100' } });

    const name = 'GA Travelcard for 3 months (3 × 1-month GA Travelcard) + tickets for the time after that (CHF 75)';
    expect(readOptions()).toContainEqual([name, "CHF 1'470"]);
    expect(readResults()).toContain(`${text.bestOption}${name}CHF 1'470`);
    fireEvent.click(Array.from(container.querySelectorAll('button[aria-expanded]')).find(button => button.textContent!.includes(name))!);
    expect(readResults()).toContain(
      `1-month GA Travelcard (${text.secondClass}): CHF 465 × 3 months${text.gaLaterTickets.replace('{cost}', 'CHF 75')}`
      + `${text.gaOneMonthInfo}${text.annualPriceWouldBe.replace('{cost}', "CHF 4'095")}${text.gaBudgetSpread}${text.unlimitedTravel}`
    );
    expect(readResults()).not.toContain(text.gaRoutesStartTogether); // There is only one

    // No duration, so only the annual GA
    enterDirectAmount('20000');
    expect(readOptions()).toContainEqual([text.ga, "CHF 4'095"]);
  });

  test('should give the frequency toggle the border colour of its route', () => {
    const { container } = renderApp();
    fireEvent.click(screen.getByRole('button', { name: text.addRoute }));
    const toggles = screen.getAllByRole('button', { name: text.weekly }).map(button => button.parentElement);
    expect(toggles).toHaveLength(2);
    toggles.forEach((toggle, index) => expect(toggle).toHaveClass('border-2', getColorScheme(index).border200));
    // A template placeholder in a plain string ends up in the page as it is
    expect(container.innerHTML).not.toContain('${');
  });

  test('should give the duration slider the colour of its route', () => {
    renderApp();
    // The 500 shades of Tailwind
    const shades: Record<string, string> = {
      'bg-green-500': '34, 197, 94',
      'bg-blue-500': '59, 130, 246',
      'bg-purple-500': '168, 85, 247',
      'bg-orange-500': '249, 115, 22',
      'bg-pink-500': '236, 72, 153',
      'bg-teal-500': '20, 184, 166'
    };
    routeColorSchemes.slice(1).forEach(() => fireEvent.click(screen.getByRole('button', { name: text.addRoute })));

    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(routeColorSchemes.length);
    expect(sliders.map(slider => Array.from(slider.style.background.matchAll(/rgb\((\d+, \d+, \d+)\)/g), match => match[1]).slice(0, 2)))
      .toEqual(routeColorSchemes.map(({ buttonBg }) => [shades[buttonBg], shades[buttonBg]]));
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should have the texts for GA tickets in "%s"', language => {
    expect(translations[language].gaPlusTickets).toMatch(/\{ga\}.*\{cost\}/);
    expect(translations[language].gaPlusTicketsShort).toContain('{ga}');
    expect(translations[language].gaLaterTickets).toContain('{cost}');
  });

  test('should show the Halbtax that makes the tickets next to a monthly GA cheaper', () => {
    const { container, readResults, readOptions } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '3000' } });

    const name = 'GA Travelcard with monthly payment (6 months) + Half Fare Travelcard + tickets for the time after that (CHF 750)';
    expect(readOptions()).toContainEqual([name, "CHF 3'135"]);
    expect(readResults()).toContain(`${text.bestOption}${name}CHF 3'135`);
    expect(readResults()).toContain(`${name}:CHF 3'135${text.yourCostsLabel}`);

    const card = Array.from(container.querySelectorAll('button[aria-expanded]')).find(button => button.querySelector('h3')?.textContent?.includes(name))!;
    fireEvent.click(card);
    const tickets = text.gaLaterHalbtaxTickets.replace('{cost}', 'CHF 750');
    expect(readResults()).toContain(`CHF 365 × 6 months${text.halbtaxLabel} CHF 195${tickets}`);

    // A free Halbtax is still part of the option
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.getFreeHalbtax));
    expect(readOptions()).toContainEqual([name, "CHF 2'940"]);
    expect(readResults()).toContain(`${text.halbtaxLabel} CHF 0${tickets}`);
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should have the texts for a GA with a Halbtax in "%s"', language => {
    expect(translations[language].gaPlusHalbtaxTickets).toMatch(/\{ga\}.*\{cost\}/);
    expect(translations[language].gaPlusHalbtaxTicketsShort).toContain('{ga}');
    expect(translations[language].gaLaterHalbtaxTickets).toContain('{cost}');
  });

  describe('Halbtax Plus top-ups', () => {
    /** Text of an option card from the list of top-ups on */
    const readTopUps = (container: HTMLElement, title: string) => {
      const card = Array.from(container.querySelectorAll('button[aria-expanded]'))
        .find(button => button.querySelector('h3 span')?.textContent === title)!;
      if (card.getAttribute('aria-expanded') === 'false') {
        fireEvent.click(card);
      }
      const details = card.parentElement!.textContent!.replace(/’/g, "'");
      return details.slice(details.indexOf(text.reloads));
    };

    test.each<[string, string, string]>([
      ['one full top-up', '4000', "• 1x full: CHF 800Top up total: CHF 800"],
      ['two full top-ups', '6000', "• 2x full: CHF 1'600Top up total: CHF 1'600"],
      ['only a part of a top-up', '3000', '• 1x, 50% of the credit used: CHF 500Top up total: CHF 500'],
      ['a full top-up and a part of another', '5000', "• 1x full: CHF 800• 1x, 50% of the credit used: CHF 500Top up total: CHF 1'300"],
      // 99.8% and 0.1% of the credit
      ['a top-up that is used almost completely', '3996', '• 1x, 99% of the credit used: CHF 800Top up total: CHF 800'],
      ['a top-up that is hardly used', '2002', '• 1x, 1% of the credit used: CHF 1Top up total: CHF 1']
    ])('should list %s', (_, amount, topUps) => {
      const { container } = renderApp();
      enterDirectAmount(amount);
      expect(readTopUps(container, text.halbtaxPlus.replace('{credit}', '1000'))).toContain(`${text.reloads}${topUps}`);
    });

    test.each<[string, string, string]>([
      ['one full top-up', '12000', "• 1x full: CHF 1'575Top up total: CHF 1'575"],
      ['two full top-ups', '18000', "• 2x full: CHF 3'150Top up total: CHF 3'150"],
      ['only a part of a top-up', '6400', '• 1x, 7% of the credit used: CHF 200Top up total: CHF 200'],
      ['a full top-up and a part of another', '12400', "• 1x full: CHF 1'575• 1x, 7% of the credit used: CHF 200Top up total: CHF 1'775"],
      ['a top-up that is used almost completely', '11992', "• 1x, 99% of the credit used: CHF 1'575Top up total: CHF 1'575"],
      ['a top-up that is hardly used', '6004', '• 1x, 1% of the credit used: CHF 2Top up total: CHF 2']
    ])('should list %s next to a GA Night', (_, budget, topUps) => {
      const { container } = renderApp();
      fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'jugend' } });
      fireEvent.click(screen.getByLabelText(text.ganightCheckbox));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: budget } });
      const name = `${text.ganight} + ${text.halbtaxOnly} + ${text.halbtaxPlus.replace('{credit}', '3000')}`;
      expect(readTopUps(container, name)).toContain(`${text.reloads}${topUps}`);
    });
  });

  test('should not accept negative numbers', () => {
    const { readOptions } = renderApp();
    const enter = (input: HTMLElement, value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    };

    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    const trips = screen.getByPlaceholderText(text.placeholderTrips);
    const cost = screen.getByPlaceholderText(text.placeholderCost);
    const budget = screen.getByPlaceholderText('0');
    enter(trips, '-2');
    enter(cost, '-20');
    enter(budget, '-100');
    [trips, cost, budget].forEach(input => expect(input).toHaveValue(''));
    expect(readOptions()[0]).toEqual([text.noSubscription, 'CHF 0']);

    fireEvent.click(screen.getByRole('tab', { name: text.directInput }));
    const direct = screen.getByPlaceholderText(text.placeholderYearly);
    enter(direct, '-500');
    expect(direct).toHaveValue('');
    expect(readOptions()[0]).toEqual([text.noSubscription, 'CHF 0']);
  });

  describe('Number fields', () => {
    // Monthly trips for a year make the travel costs 12 times the product of trips and price
    const fields: [string, (value: string) => HTMLElement, number][] = [
      ['trips', value => {
        fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '10' } });
        return change(text.placeholderTrips, value);
      }, 120],
      ['price', value => {
        fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '10' } });
        return change(text.placeholderCost, value);
      }, 120],
      ['budget', value => {
        fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
        fireEvent.click(screen.getAllByRole('button', { name: text.monthly })[1]);
        return change('0', value);
      }, 12],
      ['direct amount', value => {
        fireEvent.click(screen.getByRole('tab', { name: text.directInput }));
        return change(text.placeholderYearly, value);
      }, 1]
    ];
    const change = (placeholder: string, value: string) => {
      const input = screen.getByPlaceholderText(placeholder);
      fireEvent.change(input, { target: { value } });
      return input;
    };

    describe.each(fields)('for the %s', (_, enter, factor) => {
      test.each<[string, number]>([
        ['99.90', 99.9],
        ['99,90', 99.9],
        ["1'000", 1000],
        ['1e2', 100],
        ['0.5', 0.5],
        ['-5', 0],
        ['12abc', 0]
      ])('should read "%s" as %d', (typed, amount) => {
        const { container } = renderApp();
        fireEvent.click(screen.getAllByRole('button', { name: text.monthly })[0]);
        const input = enter(typed);
        const shown = `CHF ${Math.round(amount * factor)}`.replace(/(\d)(\d{3})$/, "$1'$2");
        expect(container.querySelector('[data-results-section] h2')!.textContent!.replace('’', "'"))
          .toBe(text.costComparison.replace('{cost}', shown));

        // Keeps what the user typed, unless it does not count
        expect(input).toHaveValue(typed);
        fireEvent.blur(input);
        expect(input).toHaveValue(amount > 0 ? typed : '');
      });
    });

    test('should keep every step while an amount is typed', () => {
      renderApp();
      const input = screen.getByPlaceholderText(text.placeholderCost);
      ['0', '0.', '0.0', '0.05', '0.055'].forEach(typed => {
        fireEvent.change(input, { target: { value: typed } });
        expect(input).toHaveValue(typed);
      });
    });

    test('should show the doubled price', () => {
      const { readOptions } = renderApp();
      const input = screen.getByPlaceholderText(text.placeholderCost);
      fireEvent.change(input, { target: { value: '13,60' } });
      fireEvent.click(screen.getByTitle(text.doublePriceTooltip));
      expect(input).toHaveValue('27.2');
      expect(readOptions()[0]).toEqual([text.noSubscription, "CHF 2'827"]);
    });
  });

  // T601 (edition 13.12.2026), section 10.2.1: a reduced single costs at least CHF 2.40, but its round trip CHF 3.40, 4.00 or 4.80
  describe('Doubling the lowest reduced price', () => {
    const HINT = /^×2 can be too high here: CHF 2\.40 is the lowest reduced price/;
    const enterCost = (value: string) => fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value } });
    const double = (index = 0) => fireEvent.click(screen.getAllByTitle(text.doublePriceTooltip)[index]);
    const expectHint = (isShown: boolean) => expect(screen.queryAllByText(HINT)).toHaveLength(isShown ? 1 : 0);

    test('should tell to look up the price, until the user enters another one', () => {
      renderApp();
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      enterCost('2.40');
      expectHint(false);
      double();
      expect(screen.getByPlaceholderText(text.placeholderCost)).toHaveValue('4.8');
      expectHint(true);
      // Other changes of the route do not make the price any clearer
      fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
      double();
      expectHint(true);
      enterCost('3.40');
      expectHint(false);
    });

    test('should count for prices that are marked as reduced after doubling', () => {
      renderApp();
      enterCost('2.40');
      double();
      expectHint(false); // At full price a round trip costs exactly twice as much
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      expectHint(true);
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      expectHint(false);
    });

    test('should count for the prices of a child', () => {
      renderApp();
      fireEvent.change(screen.getByDisplayValue(text.adult), { target: { value: 'kind' } });
      fireEvent.click(screen.getByLabelText(text.alreadyChildPrices));
      enterCost('2.40');
      double();
      expectHint(true);
    });

    test.each<[string, boolean]>([['2', true], ['2.40', true], ['2.50', false], ['10', false]])('should depend on the price: CHF %s', (cost, isShown) => {
      renderApp();
      fireEvent.click(screen.getByLabelText(text.priceAlreadyHalbtax));
      enterCost(cost);
      double();
      expectHint(isShown);
    });

    test('should only concern the route with this price', () => {
      renderApp();
      fireEvent.click(screen.getByRole('button', { name: text.addRoute }));
      screen.getAllByLabelText(text.priceAlreadyHalbtax).forEach(checkbox => fireEvent.click(checkbox));
      fireEvent.change(screen.getAllByPlaceholderText(text.placeholderCost)[0], { target: { value: '2.40' } });
      double(1); // CHF 20
      expectHint(false);
      double(0);
      expectHint(true);
    });
  });

  describe('Mobile summary bar', () => {
    const readBar = (container: HTMLElement) => {
      const name = container.querySelector('.fixed button > span > span:last-child')!;
      // Nothing in the bar may cut the name off
      [name, ...Array.from(name.parentElement!.querySelectorAll('*')), name.parentElement!].forEach(element =>
        expect(element).not.toHaveClass('truncate')
      );
      return name.textContent;
    };
    const change = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

    test.each<[Language, string, string]>([
      ['en', 'GA (6 months) + tickets', 'GA (6 months) + Half Fare + tickets'],
      ['de', 'GA (6 Monate) + Tickets', 'GA (6 Monate) + Halbtax + Tickets'],
      ['fr', 'AG (6 mois) + billets', 'AG (6 mois) + Demi-tarif + billets'],
      ['it', 'AG (6 mesi) + biglietti', 'AG (6 mesi) + Metà-prezzo + biglietti'],
      ['rm', 'AG (6 mais) + biglietrs', 'AG (6 mais) + mesa taxa + biglietrs']
    ])('should show a short name for a GA with tickets in "%s"', (language, withTickets, withHalbtax) => {
      const { container, readOptions } = renderApp();
      change(screen.getByRole('slider'), '6');
      change(screen.getByPlaceholderText(text.placeholderTrips), '3');
      change(screen.getByPlaceholderText(text.placeholderCost), '200');
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      change(screen.getByPlaceholderText('0'), '100');
      change(screen.getByDisplayValue('English'), language);
      expect(readBar(container)).toBe(withTickets);

      change(screen.getByPlaceholderText('0'), '3000');
      expect(readBar(container)).toBe(withHalbtax);
      // The list keeps the full name
      expect(readOptions()).toContainEqual([
        translations[language].gaPlusHalbtaxTickets
          .replace('{ga}', translations[language].gaMonthlyPayment.replace('{months}', '6'))
          .replace('{cost}', 'CHF 750'),
        "CHF 3'135"
      ]);
    });

    test.each<[Language, string, string, string]>([
      ['en', '1-month GA', '3 × 1-month GA', 'GA (6 months)'],
      ['de', 'GA-Monatskarte', '3 GA-Monatskarten', 'GA (6 Monate)'],
      ['fr', 'Carte mensuelle AG', '3 cartes mensuelles AG', 'AG (6 mois)'],
      ['it', 'Carta mensile AG', '3 carte mensili AG', 'AG (6 mesi)'],
      ['rm', 'Carta mensila AG', '3 cartas mensilas AG', 'AG (6 mais)']
    ])('should show a short name for a GA for some months in "%s"', (language, one, three, six) => {
      const { container } = renderApp();
      change(screen.getByPlaceholderText(text.placeholderTrips), '5');
      change(screen.getByPlaceholderText(text.placeholderCost), '200');
      change(screen.getByDisplayValue('English'), language);
      [['1', one], ['3', three], ['6', six], ['12', translations[language].ga]].forEach(([months, name]) => {
        change(screen.getByRole('slider'), months);
        expect(readBar(container)).toBe(name);
      });
    });

    test('should show a short name for a GA Night with Halbtax Plus', () => {
      const { container } = renderApp();
      change(screen.getByDisplayValue(text.adult), 'jugend');
      fireEvent.click(screen.getByLabelText(text.ganightCheckbox));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
      change(screen.getByPlaceholderText(text.placeholderTrips), '10');
      change(screen.getByPlaceholderText('0'), '2400');
      expect(readBar(container)).toBe(`${text.ganight} + ${text.halbtaxPlus.replace('{credit}', '1000')}`);
    });

    test('should show the same name as the list for all other options', () => {
      const { container } = renderApp();
      expect(readBar(container)).toBe(text.halbtaxPlus.replace('{credit}', '1000'));
      enterDirectAmount('100');
      expect(readBar(container)).toBe(text.noSubscription);
      enterDirectAmount('20000');
      expect(readBar(container)).toBe(text.ga);
    });
  });

  test('should show the break-even points', () => {
    const { readResults } = renderApp();
    openAdditionalInfo();
    expect(readResults()).toContain(`${text.actualHalbtaxBreakEven}CHF 391`);
    // For more trips on this route, a Streckenabo always costs less than a GA
    expect(readResults()).not.toContain(text.actualGABreakEven);
    enterDirectAmount('2078');
    expect(readResults()).toContain(`${text.actualHalbtaxBreakEven}CHF 391`);
    expect(readResults()).toContain(text.actualGABreakEven);
    expect(readResults()).toContain("CHF 9'801");
  });

  test('should not show 100% before the GA is the best option', () => {
    const { container, readResults } = renderApp();
    openAdditionalInfo();
    enterDirectAmount('9780');
    expect(readResults()).toContain(`99% ${text.percentageOfWayThere}`);
    expect(readResults()).not.toContain(text.gaIsOptimal);
    expect(container.querySelector('.bg-purple-100 > div[style]')).toHaveStyle({ width: '99%' });

    enterDirectAmount('9801');
    expect(readResults()).toContain(`100% ${text.percentageOfWayThere}`);
    expect(readResults()).toContain(text.gaIsOptimal);

    enterDirectAmount('4094');
    expect(readResults()?.match(/\(\d+%\)/g)).toEqual(['(1050%)', '(99%)']);
  });

  test('should not call the GA optimal because of a dog pass', () => {
    const { readResults, readOptions } = renderApp();
    openAdditionalInfo();
    enterDirectAmount('9500');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.hundePass, { exact: false }));

    expect(readOptions()).toContainEqual([text.halbtaxPlus.replace('{credit}', '2000'), "CHF 4'315"]);
    expect(readOptions()).toContainEqual([text.ga, "CHF 4'465"]);
    expect(readResults()).toContain(`97% ${text.percentageOfWayThere}`);
    expect(readResults()).not.toContain(text.gaIsOptimal);

    enterDirectAmount('9900');
    expect(readResults()).toContain(text.gaIsOptimal);
  });
});
