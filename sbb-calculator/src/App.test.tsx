import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from './App';
import { Language, translations } from './translations';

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
    // Two round trips a week for CHF 20
    expect(readOptions()).toEqual([
      [text.noSubscription, "CHF 2'078"],
      [text.halbtaxOnly, "CHF 1'234"],
      [text.halbtaxPlus.replace('{credit}', '1000'), "CHF 1'026"],
      [text.halbtaxPlus.replace('{credit}', '2000'), "CHF 1'234"],
      [text.halbtaxPlus.replace('{credit}', '3000'), "CHF 1'234"],
      [text.ga, "CHF 4'095"]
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

  test('should name the monthly GA and show its billed months', () => {
    const { readOptions } = renderApp();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '7' } });
    expect(readOptions()).toContainEqual([`${text.ga} (7 months)`, "CHF 2'555"]);
  });

  test('should show the tickets that a monthly GA needs for a yearly budget', () => {
    const { container, readResults, readOptions } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '100' } });

    const name = 'GA Travelcard (6 months) + tickets for the rest of the year (CHF 50)';
    expect(readOptions()).toContainEqual([name, "CHF 2'240"]);
    expect(readResults()).toContain(`${text.bestOption}${name}CHF 2'240`);
    expect(readResults()).toContain(`${name}:CHF 2'240${text.yourCostsLabel}`);
    expect(readResults()).toContain(`${text.bestOptionLabel.replace('{option}', name)}CHF 2'240`);

    const card = Array.from(container.querySelectorAll('button[aria-expanded]')).find(button => button.querySelector('h3')?.textContent?.includes(name))!;
    fireEvent.click(card);
    expect(readResults()).toContain(`CHF 365 × 6 months${text.gaRestOfYearTickets.replace('{cost}', 'CHF 50')}`);
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should have the texts for GA tickets in "%s"', language => {
    expect(translations[language].gaMonthsPlusTickets).toMatch(/\{months\}.*\{cost\}/);
    expect(translations[language].gaRestOfYearTickets).toContain('{cost}');
  });

  test('should show the Halbtax that makes the tickets next to a monthly GA cheaper', () => {
    const { container, readResults, readOptions } = renderApp();
    openAdditionalInfo();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '6' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderTrips), { target: { value: '10' } });
    fireEvent.change(screen.getByPlaceholderText(text.placeholderCost), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '3000' } });

    const name = 'GA Travelcard (6 months) + Half Fare Travelcard + tickets for the rest of the year (CHF 750)';
    expect(readOptions()).toContainEqual([name, "CHF 3'135"]);
    expect(readResults()).toContain(`${text.bestOption}${name}CHF 3'135`);
    expect(readResults()).toContain(`${name}:CHF 3'135${text.yourCostsLabel}`);

    const card = Array.from(container.querySelectorAll('button[aria-expanded]')).find(button => button.querySelector('h3')?.textContent?.includes(name))!;
    fireEvent.click(card);
    const tickets = text.gaRestOfYearHalbtaxTickets.replace('{cost}', 'CHF 750');
    expect(readResults()).toContain(`CHF 365 × 6 months${text.halbtaxLabel} CHF 195${tickets}`);

    // A free Halbtax is still part of the option
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.getFreeHalbtax));
    expect(readOptions()).toContainEqual([name, "CHF 2'940"]);
    expect(readResults()).toContain(`${text.halbtaxLabel} CHF 0${tickets}`);
  });

  test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should have the texts for a GA with a Halbtax in "%s"', language => {
    expect(translations[language].gaMonthsPlusHalbtaxTickets).toMatch(/\{months\}.*\{cost\}/);
    expect(translations[language].gaRestOfYearHalbtaxTickets).toContain('{cost}');
  });

  test('should not accept negative numbers', () => {
    const { readOptions } = renderApp();
    const enter = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.additionalBudgetHelp) }));
    const trips = screen.getByPlaceholderText(text.placeholderTrips);
    const cost = screen.getByPlaceholderText(text.placeholderCost);
    const budget = screen.getByPlaceholderText('0');
    enter(trips, '-2');
    enter(cost, '-20');
    enter(budget, '-100');
    [trips, cost, budget].forEach(input => expect(input).toHaveValue(null));
    expect(readOptions()[0]).toEqual([text.noSubscription, 'CHF 0']);

    enterDirectAmount('-500');
    expect(screen.getByPlaceholderText(text.placeholderYearly)).toHaveValue(null);
    expect(readOptions()[0]).toEqual([text.noSubscription, 'CHF 0']);
  });

  test('should show the break-even points', () => {
    const { readResults } = renderApp();
    openAdditionalInfo();
    expect(readResults()).toContain(`${text.actualHalbtaxBreakEven}CHF 391`);
    expect(readResults()).toContain("CHF 11'143");
  });

  test('should not show 100% before the GA is the best option', () => {
    const { container, readResults } = renderApp();
    openAdditionalInfo();
    enterDirectAmount('11100');
    expect(readResults()).toContain(`99% ${text.percentageOfWayThere}`);
    expect(readResults()).not.toContain(text.gaIsOptimal);
    expect(container.querySelector('.bg-purple-100 > div[style]')).toHaveStyle({ width: '99%' });

    enterDirectAmount('11143');
    expect(readResults()).toContain(`100% ${text.percentageOfWayThere}`);
    expect(readResults()).toContain(text.gaIsOptimal);

    enterDirectAmount('4094');
    expect(readResults()?.match(/\(\d+%\)/g)).toEqual(['(1050%)', '(99%)']);
  });

  test('should not call the GA optimal because of a dog pass', () => {
    const { readResults, readOptions } = renderApp();
    openAdditionalInfo();
    enterDirectAmount('10800');
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.halbtaxSettingsTitle) }));
    fireEvent.click(screen.getByLabelText(text.hundePass, { exact: false }));

    expect(readOptions()).toContainEqual([text.halbtaxPlus.replace('{credit}', '3000'), "CHF 4'345"]);
    expect(readOptions()).toContainEqual([text.ga, "CHF 4'465"]);
    expect(readResults()).toContain(`97% ${text.percentageOfWayThere}`);
    expect(readResults()).not.toContain(text.gaIsOptimal);

    enterDirectAmount('11200');
    expect(readResults()).toContain(text.gaIsOptimal);
  });
});
