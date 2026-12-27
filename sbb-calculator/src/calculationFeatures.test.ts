import {
  CalculationResults,
  calculateAdditionalBudgetCost,
  calculateBreakEvenPoints,
  calculateFareOptions,
  calculateRouteTicketCosts,
  calculateSavingsPercent,
  calculateStreckenabo,
  findBreakEvenPoint,
  GANightDetails,
  getRoundTripPrices,
  Route,
  StreckenaboOption,
  SubscriptionSettings
} from './calculationUtils';
import { makeInputs, makeRoute } from './calculationTestHelpers';
import { AgeGroup, getHalbtaxPrice, getStreckenaboPrices } from './pricing';

const totals = (results: CalculationResults) =>
  results.options.map(option => [option.type, Math.round(option.total * 100) / 100]);

const gaNightOf = (results: CalculationResults): GANightDetails | undefined => {
  const option = results.options.find(o => o.type === 'ganight');
  return option?.type === 'ganight' ? option.gaNightDetails : undefined;
};

const breakEvenFor = (overrides: Parameters<typeof makeInputs>[0]) => {
  const inputs = makeInputs(overrides);
  return calculateBreakEvenPoints(inputs, calculateFareOptions(inputs));
};

/** At full price, for an adult without a subscription */
const routeCosts = (route: Parameters<typeof makeRoute>[0]) => calculateRouteTicketCosts(makeRoute(route), 'erwachsene');

describe('Route costs', () => {
  test('should count 4.33 weeks per month for weekly trips', () => {
    expect(routeCosts({ trips: 2, cost: 20 })).toBeCloseTo(2078.4, 6);
    expect(routeCosts({ trips: 2, cost: 20, durationMonths: 3 })).toBeCloseTo(519.6, 6);
  });

  test('should count monthly trips once per month', () => {
    expect(routeCosts({ trips: 2, cost: 20, frequencyType: 'monthly' })).toBe(480);
    expect(routeCosts({ trips: 2, cost: 20, frequencyType: 'monthly', durationMonths: 5 })).toBe(200);
  });

  test('should return what the traveller pays without a subscription for a reduced price', () => {
    const route = makeRoute({ trips: 2, cost: 20, frequencyType: 'monthly', isHalbtaxPrice: true });
    expect(calculateRouteTicketCosts(route, 'erwachsene')).toBe(960);
    expect(calculateRouteTicketCosts(route, 'kind')).toBe(480);
  });

  test('should treat cleared fields as zero', () => {
    expect(routeCosts({ trips: '' })).toBe(0);
    expect(routeCosts({ cost: '' })).toBe(0);
  });
});

describe('Additional budget', () => {
  const routes = [makeRoute({ durationMonths: 3 }), makeRoute({ id: 2, durationMonths: 8 })];
  const budget = (additionalBudget: number | '', additionalBudgetFrequency: 'weekly' | 'monthly' | 'yearly') =>
    calculateAdditionalBudgetCost({ routes, additionalBudget, additionalBudgetFrequency });

  test('should run as long as the longest route, unless it is yearly', () => {
    expect(budget(100, 'weekly')).toBeCloseTo(3464, 6); // 100 * 8 * 4.33
    expect(budget(100, 'monthly')).toBe(800);
    expect(budget(100, 'yearly')).toBe(100);
  });

  test('should ignore empty, zero and negative budgets', () => {
    expect(budget('', 'monthly')).toBe(0);
    expect(budget(0, 'monthly')).toBe(0);
    expect(budget(-50, 'monthly')).toBe(0);
  });

  test('should add to the travel costs and respect Halbtax prices', () => {
    const inputs = makeInputs({ routes: [{ trips: 10, cost: 10, frequencyType: 'monthly' }], additionalBudget: 300 });
    const fullPrice = calculateFareOptions(inputs);
    expect(fullPrice.yearlySpendingFull).toBe(1500); // 1200 + 300
    expect(fullPrice.halbtaxTicketCosts).toBe(750);

    const halbtaxPrice = calculateFareOptions({ ...inputs, additionalBudgetIsHalbtax: true });
    expect(halbtaxPrice.yearlySpendingFull).toBe(1800); // 1200 + 2 * 300
    expect(halbtaxPrice.halbtaxTicketCosts).toBe(900);
  });

  test('should only count for routes, not for other input modes', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1000, additionalBudget: 300 }));
    expect(result.yearlySpendingFull).toBe(1000);
  });
});

describe('Direct and PDF amounts', () => {
  test('should double a direct amount entered at Halbtax price', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1500, directIsHalbtaxPrice: true }));
    expect(result.yearlySpendingFull).toBe(3000);
    expect(result.halbtaxTicketCosts).toBe(1500);
  });

  test('should treat a cleared direct amount as zero', () => {
    expect(calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: '' })).yearlySpendingFull).toBe(0);
  });

  test('should use the PDF total in PDF mode', () => {
    const inputs = makeInputs({ inputMode: 'pdf', pdfTotal: 1200.5, yearlySpendingDirect: 9999 });
    expect(calculateFareOptions(inputs).yearlySpendingFull).toBe(1200.5);
    expect(calculateFareOptions({ ...inputs, pdfIsHalbtaxPrice: true }).yearlySpendingFull).toBe(2401);
    expect(calculateFareOptions({ ...inputs, pdfTotal: null }).yearlySpendingFull).toBe(0);
  });
});

describe('Negative amounts', () => {
  const nothing = calculateFareOptions(makeInputs({ inputMode: 'direct' }));

  test('should count as zero when entered directly or read from a PDF', () => {
    expect(calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: -500 }))).toEqual(nothing);
    expect(calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: -500, directIsHalbtaxPrice: true }))).toEqual(nothing);
    expect(calculateFareOptions(makeInputs({ inputMode: 'pdf', pdfTotal: -500 }))).toEqual(nothing);
    expect(nothing.bestOption).toEqual({ type: 'none', total: 0 });
  });

  test('should count as zero in every field of a route', () => {
    expect(routeCosts({ trips: -2 })).toBe(0);
    expect(routeCosts({ cost: -20 })).toBe(0);
    expect(routeCosts({ durationMonths: -3 })).toBe(0);
    expect(routeCosts({ trips: -2, cost: -20 })).toBe(0);
  });

  test('should not reduce the costs of other travel', () => {
    const route = { trips: 2, cost: 30 };
    const alone = calculateFareOptions(makeInputs({ routes: [route] }));
    const withNegativeRoute = calculateFareOptions(makeInputs({ routes: [route, { id: 2, cost: -20 }], additionalBudget: -100 }));
    expect(withNegativeRoute.options).toEqual(alone.options);

    // A weekly or monthly budget lasts as long as the longest route
    const budget = { additionalBudget: 100, additionalBudgetFrequency: 'monthly' as const };
    expect(calculateAdditionalBudgetCost({ ...budget, routes: [makeRoute({ durationMonths: -3 })] })).toBe(0);
  });
});

describe('Halbtax and passes', () => {
  test('should charge nothing for a free Halbtax', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 3000, getFreeHalbtax: true }));
    expect(result.halbtaxTotal).toBe(1500);
    expect(result.halbtaxPlusOptions[0].total).toBe(1300); // 800 + CHF 500 of the deposit of a reload
  });

  test('should let a free Halbtax pay off from the start', () => {
    const direct = { inputMode: 'direct' as const, getFreeHalbtax: true };
    expect(breakEvenFor({ ...direct, yearlySpendingDirect: 2500 }).halbtaxVsTickets).toEqual({ cost: 0, percentReached: 100 });
    expect(breakEvenFor({ ...direct, yearlySpendingDirect: 0 }).halbtaxVsTickets).toEqual({ cost: 0, percentReached: 100 });
  });

  test('should add dog and bike passes to every option', () => {
    const inputs = makeInputs({
      age: 'jugend',
      routes: [{ trips: 2, cost: 30, isGANightEligible: true }, { id: 2, trips: 1, cost: 60 }]
    });
    const without = totals(calculateFareOptions(inputs));
    const plus = (amount: number) => without.map(([type, total]) => [type, expect.closeTo((total as number) + amount, 1)]);

    expect(without.map(([type]) => type)).toEqual(['none', 'halbtax', 'halbtaxplus', 'halbtaxplus', 'halbtaxplus', 'ganight', 'ga', 'streckenabo']);
    expect(totals(calculateFareOptions({ ...inputs, hasHundePass: true }))).toEqual(plus(370));
    expect(totals(calculateFareOptions({ ...inputs, hasVeloPass: true }))).toEqual(plus(280));
    expect(totals(calculateFareOptions({ ...inputs, hasHundePass: true, hasVeloPass: true }))).toEqual(plus(650));
  });

  test('should leave the passes out of the travel costs', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1000, hasHundePass: true }));
    expect(result.yearlySpendingFull).toBe(1000);
    expect(result.noAboTotal).toBe(1370);
  });

  test('should not count dog and bike passes, which every option pays for', () => {
    const direct = { inputMode: 'direct' as const, yearlySpendingDirect: 9500 };
    const withoutPasses = breakEvenFor(direct);
    expect(withoutPasses).toMatchObject({
      currentCosts: 9500,
      halbtaxVsTickets: { cost: 390 },
      gaVsTickets: { cost: 4095 },
      gaBest: { cost: 9801, percentReached: expect.closeTo(96.93, 2) },
      isGABest: false
    });
    expect(breakEvenFor({ ...direct, hasHundePass: true })).toEqual(withoutPasses);
    expect(breakEvenFor({ ...direct, hasHundePass: true, hasVeloPass: true })).toEqual(withoutPasses);
  });

  test('should call the GA the best option exactly when the main calculation does', () => {
    const isGABest = (yearlySpendingDirect: number) =>
      breakEvenFor({ inputMode: 'direct', yearlySpendingDirect, hasHundePass: true }).isGABest;
    expect(isGABest(9800)).toBe(false); // 195 + 2 * 1500 + 900 of Halbtax tickets, exactly as much as the GA
    expect(isGABest(9800.5)).toBe(true); // wins above CHF 9800, which the view rounds up to whole francs
    expect(isGABest(9801)).toBe(true);
  });
});

// Alliance SwissPass, editions of 13.12.2026: T600 section 2.3.1 (half price from 6 to 15.99 years),
// T654 sections 5.2 and 5.3.2.1 (no Halbtax under 16), T658 section 2.1.7 (Halbtax Plus from 6 years)
describe('Children', () => {
  const directFor = (yearlySpendingDirect: number, overrides = {}) =>
    calculateFareOptions(makeInputs({ age: 'kind', inputMode: 'direct', yearlySpendingDirect, ...overrides }));

  test('should pay half of the full price without a subscription, in every input mode', () => {
    expect(directFor(1000)).toMatchObject({ yearlySpendingFull: 500, noAboTotal: 500, halbtaxTicketCosts: 500 });
    expect(directFor(0, { inputMode: 'pdf', pdfTotal: 1000 }).noAboTotal).toBe(500);
    const routes = [{ trips: 2, cost: 20 }];
    expect(directFor(0, { inputMode: 'simple', routes: routes.map(makeRoute) }).noAboTotal).toBeCloseTo(1039.2, 6);
    expect(directFor(0, { inputMode: 'simple', routes: [], additionalBudget: 300 }).noAboTotal).toBe(150);
  });

  test('should not halve prices that are already for children', () => {
    expect(directFor(500, { directIsHalbtaxPrice: true })).toEqual(directFor(1000));
    expect(directFor(0, { inputMode: 'pdf', pdfTotal: 500, pdfIsHalbtaxPrice: true }).noAboTotal).toBe(500);
    const simple = { inputMode: 'simple', routes: [makeRoute({ trips: 2, cost: 10, isHalbtaxPrice: true })] };
    expect(directFor(0, simple).noAboTotal).toBeCloseTo(1039.2, 6);
    expect(directFor(0, { inputMode: 'simple', routes: [], additionalBudget: 150, additionalBudgetIsHalbtax: true }).noAboTotal).toBe(150);
  });

  test('should never be offered a Halbtax', () => {
    [0, 100, 1000, 4000, 20000].forEach(amount => {
      const result = directFor(amount);
      expect(result.options.map(option => option.type)).toEqual(['none', 'halbtaxplus', 'halbtaxplus', 'halbtaxplus', 'ga']);
      expect(result.halbtaxTotal).toBeNull();
    });
    const night = { trips: 2, cost: 30, isGANightEligible: true };
    for (let cost = 1; cost <= 30; cost++) {
      const day = { id: 2, trips: 10, cost, frequencyType: 'monthly' as const };
      expect(gaNightOf(calculateFareOptions(makeInputs({ age: 'kind', routes: [night, day] })))?.complementary).not.toBe('halbtax');
    }
  });

  test('should buy Halbtax Plus at the price for youths and without a Halbtax', () => {
    expect(totals(directFor(4000))).toEqual([
      ['none', 2000],
      ['halbtaxplus', 1200], // 600 and a full reload
      ['halbtaxplus', 1125],
      ['halbtaxplus', 1575], // The part of the package that is not refunded
      ['ga', 1780]
    ]);
    expect(directFor(4000).bestOption).toMatchObject({ type: 'halbtaxplus', credit: 2000, total: 1125 });
    // Up to the price of the smallest package it saves nothing
    expect(directFor(1200).bestOption).toEqual({ type: 'none', total: 600 });
    expect(directFor(1201).bestOption.type).toBe('halbtaxplus');
  });

  test('should buy tickets at half price for what the credit does not cover', () => {
    const [small] = directFor(3000, { allowHalbtaxPlusReload: false }).halbtaxPlusOptions;
    expect(small).toMatchObject({ total: 1100, coveredByCredit: 1000, halbtaxTicketsAfterCredit: 500 });
  });

  test('should ignore the settings for a Halbtax', () => {
    [1000, 4000, 9000].forEach(amount => {
      expect(directFor(amount, { getFreeHalbtax: true })).toEqual(directFor(amount));
      expect(directFor(amount, { isNewCustomer: false })).toEqual(directFor(amount));
    });
  });

  test('should pay other travel next to a GA Night at half price', () => {
    const night = { trips: 2, cost: 30, isGANightEligible: true };
    const day = { id: 2, trips: 5, cost: 10, frequencyType: 'monthly' as const };
    expect(gaNightOf(calculateFareOptions(makeInputs({ age: 'kind', routes: [night, day] }))))
      .toEqual({ total: 399, complementary: null, nonCoveredCosts: 300 }); // 99 + 600 / 2
  });

  test('should compare the Streckenabo with tickets at half price', () => {
    const estimateFor = (trips: number, overrides = {}) =>
      calculateFareOptions(makeInputs({ age: 'kind', routes: [{ trips, cost: 20, ...overrides }] })).streckenabos[0];
    // The pass for CHF 1255.50 comes from the full price. The tickets cost CHF 1039.20 and 2598
    expect(estimateFor(2)).toMatchObject({ annualPrice: expect.closeTo(1255.5, 6), isWorthwhile: false });
    expect(estimateFor(2).alternatives.noAboTotal).toBeCloseTo(1039.2, 6);
    expect(estimateFor(5).isWorthwhile).toBe(true);
    expect(estimateFor(5).alternatives.noAboTotal).toBeCloseTo(2598, 6);
    expect(estimateFor(5, { cost: 10, isHalbtaxPrice: true })).toMatchObject({ annualPrice: expect.closeTo(1255.5, 6), isWorthwhile: true });
  });

  test('should compare the Streckenabo with Halbtax Plus, but not with a Halbtax', () => {
    const [estimate] = calculateFareOptions(makeInputs({ age: 'kind', routes: [{ trips: 3 }] })).streckenabos;
    // The pass costs CHF 1255.50 and the tickets CHF 1558.80. The larger package of Halbtax Plus covers them for CHF 1125
    expect(estimate).toMatchObject({
      isWorthwhile: false,
      alternatives: { halbtaxTotal: null, bestOption: { type: 'halbtaxplus', credit: 2000, total: 1125 } }
    });
  });

  test('should have break-even points for the GA, but none for a Halbtax', () => {
    const points = breakEvenFor({ age: 'kind', inputMode: 'direct', yearlySpendingDirect: 4000 });
    expect(points).toMatchObject({
      currentCosts: 2000,
      halbtaxVsTickets: null,
      halbtaxBest: null,
      gaVsTickets: { cost: 1780 },
      gaBest: { cost: 3206 }, // 1575 + what exceeds CHF 3000
      isGABest: false
    });
    // The point counts what a child pays
    expect(directFor(3206 * 2).bestOption.type).toBe('ga');
    expect(directFor(3205 * 2).bestOption.type).toBe('halbtaxplus');
  });
});

// T601 (edition 13.12.2026), section 10.2.1: a return ticket costs at least CHF 6.60, and at the reduced price CHF 3.40
describe('Lowest price of reduced tickets', () => {
  // CHF 792 of return tickets for 1-4 km in a year, which cost CHF 408 at the reduced price and not CHF 396
  const shortRoute = { trips: 10, cost: 6.6, frequencyType: 'monthly' as const };
  const resultsFor = (overrides = {}) => calculateFareOptions(makeInputs({ routes: [shortRoute], ...overrides }));

  test.each<[number | '', number, string]>([
    [6.6, 3.4, 'the lowest full price'],
    [6.8, 3.4, 'twice the lowest reduced price'],
    [8, 4, 'the next distance'],
    [20, 10, 'longer distances'],
    [11.2, 5.6, 'the lowest full price in 1st class'],
    [5, 3.4, 'less than the lowest full price'],
    [3, 3, 'less than the lowest reduced price'],
    [0, 0, 'nothing'],
    ['', 0, 'a cleared field']
  ])('should reduce a round trip for CHF %s to CHF %d: %s', (cost, reduced) => {
    expect(getRoundTripPrices({ cost, isHalbtaxPrice: false })).toEqual({ full: cost || 0, reduced });
  });

  test.each<[number, number, string]>([
    [3.4, 6.6, 'the lowest reduced price'],
    [4, 8, 'the next distance'],
    [10, 20, 'longer distances'],
    [2.4, 4.8, 'less than the lowest reduced price']
  ])('should keep a reduced price of CHF %d, for a full price of CHF %d: %s', (cost, full) => {
    expect(getRoundTripPrices({ cost, isHalbtaxPrice: true })).toEqual({ full, reduced: cost });
  });

  test('should count for the Halbtax and Halbtax Plus', () => {
    const result = resultsFor();
    expect(result.yearlySpendingFull).toBeCloseTo(792, 6);
    expect(result.halbtaxTicketCosts).toBeCloseTo(408, 6);
    expect(result.halbtaxTotal).toBeCloseTo(603, 6); // 195 + 408
    expect(result.halbtaxPlusOptions[0].coveredByCredit).toBeCloseTo(408, 6);
    expect(totals(result).slice(0, 3)).toEqual([['none', 792], ['halbtax', 603], ['halbtaxplus', 603]]);
  });

  test('should give the same results for the full and the reduced price of a ticket', () => {
    (['kind', 'jugend', 'erwachsene'] as AgeGroup[]).forEach(age => {
      const fromReduced = resultsFor({ age, routes: [{ ...shortRoute, cost: 3.4, isHalbtaxPrice: true }] });
      expect(totals(fromReduced)).toEqual(totals(resultsFor({ age })));
      expect(fromReduced.streckenabos[0].annualPrice).toBe(resultsFor({ age }).streckenabos[0].annualPrice);
      expect(fromReduced.streckenabos[0].isInValidRange).toBe(true);
    });
  });

  test('should count for children in every option', () => {
    const night = { id: 2, trips: 2, cost: 30, isGANightEligible: true };
    const result = resultsFor({ age: 'kind', routes: [shortRoute, night] });
    const alone = resultsFor({ age: 'kind' });
    expect(alone.noAboTotal).toBeCloseTo(408, 6);
    expect(alone.halbtaxPlusOptions[0]).toMatchObject({ coveredByCredit: expect.closeTo(408, 6), total: expect.closeTo(408, 6) });
    expect(gaNightOf(result)).toMatchObject({ complementary: null, nonCoveredCosts: expect.closeTo(408, 6), total: expect.closeTo(507, 6) });
  });

  test('should count next to a GA Night with a Halbtax and with Halbtax Plus', () => {
    const night = { id: 2, trips: 2, cost: 30, isGANightEligible: true };
    expect(gaNightOf(resultsFor({ age: 'jugend', routes: [shortRoute, night] })))
      .toEqual({ complementary: 'halbtax', halbtaxPrice: 120, nonCoveredCosts: expect.closeTo(408, 6), total: expect.closeTo(627, 6) });
    // CHF 1224 of reduced tickets, of which the credit covers CHF 1000
    expect(gaNightOf(resultsFor({ age: 'jugend', routes: [{ ...shortRoute, trips: 30 }, night] }))).toMatchObject({
      complementary: 'halbtaxplus', credit: 1000, reloadCost: expect.closeTo(224, 6), total: expect.closeTo(99 + 120 + 600 + 224, 6)
    });
  });

  test('should not count for sums of many tickets', () => {
    // The price of each ticket is unknown
    expect(resultsFor({ inputMode: 'direct', yearlySpendingDirect: 6.6 }).halbtaxTicketCosts).toBe(3.3);
    expect(resultsFor({ inputMode: 'direct', yearlySpendingDirect: 3.4, directIsHalbtaxPrice: true }).yearlySpendingFull).toBe(6.8);
    expect(resultsFor({ inputMode: 'pdf', pdfTotal: 6.6 }).halbtaxTicketCosts).toBe(3.3);
    expect(resultsFor({ age: 'kind', inputMode: 'pdf', pdfTotal: 6.6 }).noAboTotal).toBe(3.3);
    (['weekly', 'monthly', 'yearly'] as const).forEach(additionalBudgetFrequency => {
      const budget = resultsFor({ routes: [], additionalBudget: 6.6, additionalBudgetFrequency });
      expect(budget.halbtaxTicketCosts).toBe(budget.yearlySpendingFull / 2);
    });
  });

  test('should only leave the yearly budget for the tickets next to a monthly GA with a Halbtax', () => {
    const routes = [{ trips: 10, cost: 60, durationMonths: 6 }];
    const withShortRoute = [...routes, { ...shortRoute, id: 2, durationMonths: 6 }];
    const budget = { additionalBudget: 1000 };
    expect(resultsFor({ ...budget, routes })).toMatchObject({ gaTicketCosts: 250, gaHalbtaxPrice: 195, gaTotal: 2635 });
    expect(resultsFor({ ...budget, routes: withShortRoute })).toMatchObject({ gaTicketCosts: 250, gaHalbtaxPrice: 195, gaTotal: 2635 });
  });

  test('should compare the Streckenabo with what children pay', () => {
    const estimateFor = (trips: number) => resultsFor({ age: 'kind', routes: [{ ...shortRoute, trips }] }).streckenabos[0];
    // The pass costs CHF 468, and twelve months of tickets CHF 448.80 and CHF 489.60
    expect(estimateFor(11)).toMatchObject({ annualPrice: 468, isWorthwhile: false });
    expect(estimateFor(12)).toMatchObject({ annualPrice: 468, isWorthwhile: true });
    // Half of the full price would be CHF 465.30 for 11.75 trips
    expect(estimateFor(11.75).isWorthwhile).toBe(true);
  });

  test('should move the break-even points of the Halbtax', () => {
    const points = breakEvenFor({ routes: [shortRoute] });
    // It saves CHF 3.20 of CHF 6.60
    expect(points.halbtaxVsTickets?.cost).toBeCloseTo(195 * 6.6 / 3.2, 6);
    expect(points.halbtaxBest?.cost).toBe(403);
    const bestAt = (cost: number) => resultsFor({ routes: [{ ...shortRoute, trips: cost / (12 * 6.6) }] }).bestOption.type;
    expect(bestAt(403)).toBe('halbtax');
    expect(bestAt(402)).toBe('none');

    // For more trips the Streckenabo for CHF 639 stays cheaper than a GA
    expect(points.gaBest).toBeNull();
    expect(bestAt(20000)).toBe('streckenabo');
  });

  test('should have no break-even point for a Halbtax that saves nothing', () => {
    const cheapRoute = { ...shortRoute, cost: 3 };
    expect(breakEvenFor({ routes: [cheapRoute] })).toMatchObject({ halbtaxVsTickets: null, halbtaxBest: null });
    expect(breakEvenFor({ routes: [cheapRoute], getFreeHalbtax: true }).halbtaxVsTickets).toBeNull();
    expect(resultsFor({ routes: [cheapRoute] }).bestOption.type).toBe('none');
  });
});

// Alliance SwissPass T654 and T658 (editions 13.12.2026)
describe('Travellers with disabilities under 25', () => {
  const directFor = (yearlySpendingDirect: number, overrides = {}) =>
    calculateFareOptions(makeInputs({ age: 'behinderung', isUnder25: true, inputMode: 'direct', yearlySpendingDirect, ...overrides }));

  test('should pay the Halbtax price for young people', () => {
    // Sections 5.3.2.1 and 13.2.2. CHF 500 of tickets
    expect(directFor(1000).halbtaxTotal).toBe(620);
    expect(directFor(1000, { isNewCustomer: false }).halbtaxTotal).toBe(600);
    expect(directFor(1000, { isUnder25: false }).halbtaxTotal).toBe(695);
    expect(directFor(1000, { isUnder25: false, isNewCustomer: false }).halbtaxTotal).toBe(675);
    expect(directFor(1000, { getFreeHalbtax: true }).halbtaxTotal).toBe(500);
  });

  test('should pay the Halbtax price for young people next to a monthly GA and in the break-even point', () => {
    const inputs = { age: 'behinderung' as const, isUnder25: true };
    const result = calculateFareOptions(makeInputs({ ...inputs, routes: [{ trips: 10, cost: 60, durationMonths: 6 }], additionalBudget: 1000 }));
    expect(result).toMatchObject({ gaTotal: 1840, gaTicketCosts: 250, gaHalbtaxPrice: 120 }); // 1470 + 120 + 250
    expect(breakEvenFor({ ...inputs, inputMode: 'direct', yearlySpendingDirect: 100 }).halbtaxVsTickets?.cost).toBe(240);
  });

  test('should buy the Halbtax Plus packages for young people', () => {
    // T658, sections 2.1.7 and 3.3. CHF 2000 of tickets
    expect(totals(directFor(4000)).filter(([type]) => type === 'halbtaxplus'))
      .toEqual([['halbtaxplus', 1320], ['halbtaxplus', 1245], ['halbtaxplus', 1695]]);
    expect(totals(directFor(4000, { isUnder25: false })).filter(([type]) => type === 'halbtaxplus'))
      .toEqual([['halbtaxplus', 1795], ['halbtaxplus', 1695], ['halbtaxplus', 2195]]);
    // The same as for young people without a disability, apart from the GA
    [500, 1300, 4000, 9000].forEach(amount =>
      [true, false].forEach(allowHalbtaxPlusReload =>
        expect(directFor(amount, { allowHalbtaxPlusReload }).options.slice(0, -1))
          .toEqual(directFor(amount, { allowHalbtaxPlusReload, age: 'jugend' }).options.slice(0, -1))
      )
    );
  });

  test('should be offered the GA Night', () => {
    // T654, section 6.1.1. CHF 3117.60 of tickets at night and CHF 1800 at other times
    const routes = [{ trips: 2, cost: 30, isGANightEligible: true }, { id: 2, trips: 10, cost: 15, frequencyType: 'monthly' as const }];
    const inputs = makeInputs({ age: 'behinderung', isUnder25: true, routes });
    const result = calculateFareOptions(inputs);
    expect(gaNightOf(result)).toMatchObject({ total: 819, complementary: 'halbtaxplus', credit: 1000, halbtaxPrice: 120 });
    expect(gaNightOf(result)).toEqual(gaNightOf(calculateFareOptions({ ...inputs, age: 'jugend' })));
    expect(result.bestOption.type).toBe('ganight');
    expect(gaNightOf(calculateFareOptions({ ...inputs, isUnder25: false }))).toBeUndefined();
    expect(gaNightOf(calculateFareOptions({ ...inputs, isFirstClass: true }))).toBeUndefined();
  });

  test('should lose the Halbtax as the best option where the smallest package for young people takes over', () => {
    const inputs = makeInputs({ age: 'behinderung', isUnder25: true, inputMode: 'direct' });
    expect(findBreakEvenPoint('halbtax', inputs)).toBe(241);
    expect(directFor(1200).bestOption.type).toBe('halbtax');
    expect(directFor(1201).bestOption.type).toBe('halbtaxplus');
  });

  test('should pay the same for the GA at every age', () => {
    // Sections 4.2.6 and 13.2.1 have one price, below the one for young people
    [false, true].forEach(isUnder25 => {
      expect(directFor(1000, { isUnder25 }).gaTotal).toBe(2725);
      expect(directFor(1000, { isUnder25, isFirstClass: true }).gaTotal).toBe(4320);
      const halfYear = { inputMode: 'simple', routes: [makeRoute({ durationMonths: 6 })], isUnder25 };
      expect(directFor(0, halfYear).gaTotal).toBe(1470);
      expect(directFor(0, { ...halfYear, isFirstClass: true }).gaTotal).toBe(2280);
    });
  });
});

describe('Halbtax Plus refund', () => {
  test('should refund the unused deposit, but not the bonus', () => {
    // CHF 500 of tickets: the adult package for CHF 800 gives back CHF 300
    const [small] = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1000 })).halbtaxPlusOptions;
    expect(small).toMatchObject({ credit: 1000, cost: 800, effectiveCost: 500, refundAmount: 300, coveredByCredit: 500, total: 695 });

    // CHF 900 of tickets: the deposit is used up, only bonus credit is left
    const [large] = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1800 })).halbtaxPlusOptions;
    expect(large).toMatchObject({ effectiveCost: 800, refundAmount: 0, coveredByCredit: 900, total: 995 });
  });

  test('should prefer the plain Halbtax when a package only costs as much as the tickets', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 1000 }));
    expect(result.bestOption.type).toBe('halbtax');
    expect(result.bestOption.total).toBe(695);
  });

  test('should cost exactly as much as the plain Halbtax up to the price of the package', () => {
    // Weekly trips give amounts such as CHF 259.8, where rounding could break the tie
    for (let cost = 5; cost <= 60; cost += 2.5) {
      const result = calculateFareOptions(makeInputs({ routes: [{ trips: 0.5, cost }] }));
      result.halbtaxPlusOptions.forEach(option => expect(option.total).toBe(result.halbtaxTotal));
    }
    const result = calculateFareOptions(makeInputs({ routes: [{ trips: 1, cost: 10 }] }));
    expect(result.bestOption).toEqual({ type: 'halbtax', total: expect.closeTo(454.8, 6) });
  });
});

describe('Savings', () => {
  test('should be a share of the costs without a subscription', () => {
    const savings = (yearlySpendingDirect: number | '', overrides = {}) =>
      calculateSavingsPercent(calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect, ...overrides })));

    expect(savings(1000)).toBeCloseTo(30.5, 6); // CHF 695 instead of CHF 1000
    expect(savings(300)).toBe(0);
    expect(savings(0)).toBe(0);
    expect(savings('')).toBe(0);
    expect(savings(0, { hasHundePass: true })).toBe(0);
  });
});

describe('GA prices', () => {
  const gaFor = (durationMonths: number, overrides = {}) => {
    const { gaTotal, gaType, gaMonthsUsed, gaPricePerMonth } = calculateFareOptions(makeInputs({ routes: [{ durationMonths }], ...overrides }));
    return { gaTotal, gaType, gaMonthsUsed, gaPricePerMonth };
  };

  test('should bill at least six months of the GA with monthly payment', () => {
    // A fifth GA for one month would cost CHF 2325 in total
    expect(gaFor(5)).toEqual({ gaTotal: 2190, gaType: 'monthlyPayment', gaMonthsUsed: 6, gaPricePerMonth: 365 });
    expect(gaFor(6)).toEqual({ gaTotal: 2190, gaType: 'monthlyPayment', gaMonthsUsed: 6, gaPricePerMonth: 365 });
  });

  test('should use the GA with monthly payment while it is cheaper than the annual one', () => {
    expect(gaFor(11)).toEqual({ gaTotal: 4015, gaType: 'monthlyPayment', gaMonthsUsed: 11, gaPricePerMonth: 365 });
    expect(gaFor(12)).toEqual({ gaTotal: 4095, gaType: 'annual', gaMonthsUsed: undefined, gaPricePerMonth: undefined });
  });

  test('should use GAs for one month while they cost less than the minimum term of the other one', () => {
    [1, 2, 3, 4].forEach(months =>
      expect(gaFor(months)).toEqual({ gaTotal: months * 465, gaType: 'oneMonth', gaMonthsUsed: months, gaPricePerMonth: 465 })
    );
  });

  // T654 (edition 13.12.2026), section 13.2.5: only two age groups, and no price for disabilities
  test.each<[string, Parameters<typeof makeInputs>[0], number, number, number, number]>([
    ['kind', { age: 'kind' }, 310, 3, 520, 3],
    ['jugend', { age: 'jugend' }, 310, 5, 520, 4],
    ['fuenfundzwanzig', { age: 'fuenfundzwanzig' }, 465, 4, 730, 4],
    ['erwachsene', { age: 'erwachsene' }, 465, 4, 730, 4],
    ['senior', { age: 'senior' }, 465, 3, 730, 3],
    ['behinderung', { age: 'behinderung' }, 465, 3, 730, 3],
    ['behinderung under 25', { age: 'behinderung', isUnder25: true }, 310, 4, 520, 4]
  ])('should use GAs for one month as long as they cost less for %s in both classes', (_, traveller, second, monthsSecond, first, monthsFirst) => {
    ([[false, second, monthsSecond], [true, first, monthsFirst]] as const).forEach(([isFirstClass, price, longest]) => {
      const oneMonthDurations = Array.from({ length: 12 }, (__, index) => index + 1)
        .filter(months => gaFor(months, { ...traveller, isFirstClass }).gaType === 'oneMonth');
      expect(oneMonthDurations).toEqual(Array.from({ length: longest }, (__, index) => index + 1));
      expect(gaFor(longest, { ...traveller, isFirstClass })).toMatchObject({ gaTotal: longest * price, gaPricePerMonth: price });
    });
  });

  test('should need no Halbtax for GAs for one month, and pay the same as an existing customer', () => {
    [{ isNewCustomer: false }, { getFreeHalbtax: true }].forEach(settings =>
      expect(calculateFareOptions(makeInputs({ routes: [{ durationMonths: 2 }], ...settings }))).toMatchObject({ gaTotal: 930, gaHalbtaxPrice: undefined })
    );
  });

  test('should make GAs for one month the best option for a lot of travel in a short time', () => {
    // CHF 5196 of tickets in three months
    const inputs = makeInputs({ routes: [{ trips: 2, cost: 200, durationMonths: 3 }] });
    const result = calculateFareOptions(inputs);
    expect(result.bestOption).toEqual({ type: 'ga', total: 1395 });
    expect(calculateBreakEvenPoints(inputs, result)).toMatchObject({ gaVsTickets: { cost: 1395 }, isGABest: true });
  });

  test.each<[AgeGroup, number, number, number, number]>([
    ['kind', 971.2, 1605.7, 1780, 2955], // The annual GA, cancelled after six months
    ['jugend', 1562.5, 2490, 2875, 4610], // Cancelled as well, but only in 2nd class
    ['fuenfundzwanzig', 1890, 2970, 3535, 5730],
    ['erwachsene', 2190, 3510, 4095, 6770],
    ['senior', 1770, 2790, 3260, 5260],
    ['behinderung', 1470, 2280, 2725, 4320]
  ])('should price six months and a year for %s in both classes', (age, halfSecond, halfFirst, yearSecond, yearFirst) => {
    expect(gaFor(6, { age }).gaTotal).toBe(halfSecond);
    expect(gaFor(6, { age, isFirstClass: true }).gaTotal).toBe(halfFirst);
    expect(gaFor(12, { age }).gaTotal).toBe(yearSecond);
    expect(gaFor(12, { age, isFirstClass: true }).gaTotal).toBe(yearFirst);
  });

  // T654 (edition 13.12.2026), section 4.5.3, and T600.9 (same edition), sections 1.4.1 and 6.2.2.1
  describe('cancelled before the year is over', () => {
    const resultFor = (durationMonths: number, overrides = {}) => calculateFareOptions(makeInputs({ routes: [{ durationMonths }], ...overrides }));

    test('should give back what 9% for each month used and the fee leave', () => {
      const result = resultFor(6, { age: 'kind' });
      expect(result).toMatchObject({ gaType: 'cancelled', gaTotal: 971.2, gaMonthsUsed: 6, gaPricePerMonth: undefined, gaTicketCosts: 0 });
      expect(result.gaRefund).toEqual({ paid: 1780, refund: expect.closeTo(818.8, 6), fee: 10, payout: expect.closeTo(808.8, 6) });
      // After eleven months 1% is left, which is still more than the fee
      expect(resultFor(11, { age: 'kind' })).toMatchObject({ gaType: 'cancelled', gaTotal: 1772.2, gaRefund: { payout: expect.closeTo(7.8, 6) } });
    });

    test('should bill the minimum term, and nothing after a whole year', () => {
      // Three GAs for one month cost CHF 930, and four of them CHF 1240
      expect(resultFor(3, { age: 'kind' })).toMatchObject({ gaType: 'oneMonth', gaTotal: 930, gaRefund: undefined });
      expect(resultFor(4, { age: 'kind' })).toMatchObject({ gaType: 'cancelled', gaTotal: 971.2, gaMonthsUsed: 6 });
      expect(resultFor(12, { age: 'kind' })).toMatchObject({ gaType: 'annual', gaTotal: 1780, gaRefund: undefined });
    });

    test.each<[AgeGroup, number[], number[]]>([
      ['kind', [4, 5, 6, 7, 8, 9, 10, 11], [4, 5, 6, 7, 8, 9, 10, 11]],
      ['jugend', [6, 7, 8, 9, 10, 11], []],
      ['fuenfundzwanzig', [], []],
      ['erwachsene', [], []],
      ['senior', [7, 8, 9, 10, 11], []], // After six months it costs 40 Rappen more than the monthly payment
      ['behinderung', [], []]
    ])('should only be used where it costs less than the monthly payment: %s', (age, secondClass, firstClass) => {
      ([[false, secondClass], [true, firstClass]] as const).forEach(([isFirstClass, expected]) => {
        const durations = Array.from({ length: 12 }, (_, index) => index + 1);
        expect(durations.filter(months => resultFor(months, { age, isFirstClass }).gaType === 'cancelled')).toEqual(expected);
      });
    });

    test('should cost the same as an option of its own and in the break-even point', () => {
      const inputs = makeInputs({ age: 'jugend', hasHundePass: true, routes: [{ trips: 3, cost: 200, durationMonths: 6 }] });
      const result = calculateFareOptions(inputs);
      expect(result.bestOption).toEqual({ type: 'ga', total: 1562.5 + 370 });
      expect(calculateBreakEvenPoints(inputs, result)).toMatchObject({ gaVsTickets: { cost: 1562.5 }, isGABest: true });
      // Also as an alternative to a Streckenabo
      expect(result.streckenabos[0].alternatives).toMatchObject({ gaType: 'cancelled', gaTotal: 1562.5, bestOption: { type: 'ga', total: 1562.5 } });
    });

    test('should not be known without a duration', () => {
      expect(resultFor(6, { age: 'kind', inputMode: 'direct', yearlySpendingDirect: 5000 })).toMatchObject({ gaType: 'annual', gaTotal: 1780 });
      expect(resultFor(6, { age: 'kind', inputMode: 'pdf', pdfTotal: 5000 })).toMatchObject({ gaType: 'annual', gaTotal: 1780 });
    });
  });

  describe('next to routes that last longer', () => {
    /** Round trips per month, their price and the months of a route, which all start together */
    const gaFor = (routes: [trips: number, cost: number, durationMonths: number][], overrides = {}) =>
      calculateFareOptions(makeInputs({
        routes: routes.map(([trips, cost, durationMonths], id) => ({ id, trips, cost, durationMonths, frequencyType: 'monthly' })), ...overrides
      }));

    test('should end with the busy route and leave tickets for the other one', () => {
      // CHF 6000 of tickets in three months, and CHF 40 a month all year
      const result = gaFor([[20, 100, 3], [1, 40, 12]]);
      expect(result).toMatchObject({ gaType: 'oneMonth', gaMonthsUsed: 3, gaTicketCosts: 360, gaHalbtaxPrice: undefined, gaTotal: 1395 + 360 });
      expect(result.bestOption).toEqual({ type: 'ga', total: 1755 });
      // The order of the routes does not matter
      expect(gaFor([[1, 40, 12], [20, 100, 3]])).toMatchObject({ gaMonthsUsed: 3, gaTotal: 1755 });
    });

    test('should add a Halbtax when it makes the tickets cheaper', () => {
      expect(gaFor([[20, 100, 3], [2, 50, 12]])).toMatchObject({ gaMonthsUsed: 3, gaTicketCosts: 450, gaHalbtaxPrice: 195, gaTotal: 1395 + 195 + 450 });
      expect(gaFor([[20, 100, 3], [2, 50, 12]], { getFreeHalbtax: true })).toMatchObject({ gaTicketCosts: 450, gaHalbtaxPrice: 0, gaTotal: 1845 });
    });

    test('should use the annual GA when there is a lot of travel after a shorter one', () => {
      expect(gaFor([[20, 100, 3], [10, 100, 12]])).toMatchObject({ gaType: 'annual', gaTotal: 4095, gaTicketCosts: 0 });
    });

    test('should also end with a route in between', () => {
      // CHF 1000 a month for two months, CHF 800 for seven and CHF 20 all year
      const result = gaFor([[10, 100, 2], [8, 100, 7], [1, 20, 12]]);
      expect(result).toMatchObject({ gaType: 'monthlyPayment', gaMonthsUsed: 7, gaTicketCosts: 100, gaTotal: 7 * 365 + 100 });
    });

    test('should also end after the minimum term', () => {
      // The fifth GA for one month would cost more than the sixth month of the contract
      expect(gaFor([[20, 100, 5], [1, 50, 12]])).toMatchObject({ gaType: 'monthlyPayment', gaMonthsUsed: 6, gaTicketCosts: 300, gaTotal: 2490 });
      expect(gaFor([[20, 100, 5], [1, 50, 12]], { age: 'senior' })).toMatchObject({ gaType: 'monthlyPayment', gaMonthsUsed: 6, gaTotal: 1770 + 300 });
      expect(gaFor([[20, 100, 5], [1, 50, 12]], { age: 'kind' })).toMatchObject({ gaType: 'cancelled', gaMonthsUsed: 6, gaTicketCosts: 150, gaTotal: 1121.2 });
    });

    test('should not end before the shortest route', () => {
      // One month would cost CHF 465 and leave CHF 220 of tickets, but then no GA at all is cheaper
      const result = gaFor([[1, 10, 12], [1, 10, 12]]);
      expect(result).toMatchObject({ gaType: 'annual', gaTotal: 4095 });
      expect(gaFor([[1, 10, 9], [1, 10, 12]])).toMatchObject({ gaMonthsUsed: 9, gaTotal: 9 * 365 + 30 });
    });

    test('should ignore how long a route without any travel lasts', () => {
      expect(gaFor([[20, 100, 3], [0, 50, 12]])).toMatchObject({ gaMonthsUsed: 3, gaTotal: 1395 });
      expect(gaFor([[20, 100, 6], [1, 0, 1]])).toMatchObject({ gaMonthsUsed: 6, gaTotal: 2190 });
      // But a monthly budget runs as long as the longest route
      expect(gaFor([[20, 100, 3], [0, 50, 12]], { additionalBudget: 40, additionalBudgetFrequency: 'monthly' }))
        .toMatchObject({ gaMonthsUsed: 3, gaTicketCosts: 360, gaTotal: 1755 });
    });

    test('should count weekly trips, reduced prices and the lowest reduced price', () => {
      const busy: Partial<Route> = { trips: 10, cost: 100, durationMonths: 3 };
      const withRoute = (route: Partial<Route>, overrides = {}) => calculateFareOptions(makeInputs({ routes: [busy, { id: 2, ...route }], ...overrides }));
      // Nine months with 4.33 weeks each
      expect(withRoute({ cost: 10 })).toMatchObject({ gaTicketCosts: expect.closeTo(389.7, 6), gaHalbtaxPrice: undefined });
      expect(withRoute({ cost: 5, isHalbtaxPrice: true })).toMatchObject({ gaTicketCosts: expect.closeTo(389.7, 6), gaHalbtaxPrice: undefined });
      expect(withRoute({ cost: 20, isHalbtaxPrice: true })).toMatchObject({ gaTicketCosts: expect.closeTo(779.4, 6), gaHalbtaxPrice: 195 });
      // CHF 3.40 instead of half of CHF 6.60
      expect(withRoute({ trips: 4, cost: 6.6 })).toMatchObject({ gaTicketCosts: expect.closeTo(4 * 38.97 * 3.4, 6), gaHalbtaxPrice: 195 });
      // Children always pay it. For them, six months with money back cost less than three GAs for one month and more tickets
      expect(withRoute({ trips: 1, cost: 6.6 }, { age: 'kind' })).toMatchObject({
        gaType: 'cancelled', gaMonthsUsed: 6, gaTicketCosts: expect.closeTo(25.98 * 3.4, 6), gaHalbtaxPrice: undefined
      });
      // Travel in the hours of a GA Night needs tickets after the GA too
      expect(withRoute({ cost: 10, isGANightEligible: true }, { age: 'jugend' })).toMatchObject({ gaTicketCosts: expect.closeTo(194.85, 6), gaHalbtaxPrice: 120 });
    });

    test('should add the shares of the budget', () => {
      const routes: [number, number, number][] = [[20, 100, 3], [1, 20, 9]];
      // 6 months with CHF 20, and nine twelfths of the yearly budget
      expect(gaFor(routes, { additionalBudget: 120 })).toMatchObject({ gaMonthsUsed: 3, gaTicketCosts: 120 + 90, gaTotal: 1395 + 210 });
      // The monthly budget ends with the longest route, after nine months
      expect(gaFor(routes, { additionalBudget: 10, additionalBudgetFrequency: 'monthly' })).toMatchObject({ gaTicketCosts: 120 + 60 });
      expect(gaFor(routes, { additionalBudget: 1, additionalBudgetFrequency: 'weekly' })).toMatchObject({ gaTicketCosts: expect.closeTo(120 + 6 * 4.33, 6) });
    });

    test('should never cost more than a GA for as long as the longest route', () => {
      ([[3, 12], [2, 6], [5, 9], [1, 11], [6, 12], [8, 10]] as const).forEach(([short, long]) => [10, 100, 400].forEach(cost => {
        const longest = gaFor([[20, 100, long], [1, cost, long]]);
        expect(longest.gaTicketCosts).toBe(0);
        expect(gaFor([[20, 100, short], [1, cost, long]]).gaTotal).toBeLessThanOrEqual(longest.gaTotal);
      }));
    });

    test('should compare a single route as before', () => {
      const { streckenabos } = gaFor([[20, 100, 3], [1, 50, 12]]);
      expect(streckenabos.map(({ alternatives }) => [alternatives.gaTotal, alternatives.gaTicketCosts])).toEqual([[1395, 0], [4095, 0]]);
    });

    test('should have break-even points for more travel while the GA is valid', () => {
      // The busy route makes up what the other one leaves of the costs. Too far for a Streckenabo
      const withTotal = (total: number) => makeInputs({
        routes: [
          { trips: 1, cost: (total - 2400) / 3, frequencyType: 'monthly', durationMonths: 3 },
          { id: 2, trips: 1, cost: 200, frequencyType: 'monthly' }
        ]
      });
      // 1395 + 195 + 900
      const points = [4000, 9000].map(total => breakEvenFor(withTotal(total)));
      points.forEach(point => expect(point).toMatchObject({ gaVsTickets: { cost: 2490 }, gaBest: { cost: points[0].gaBest!.cost } }));
      expect(points.map(point => point.isGABest)).toEqual([false, true]);
      const gaBest = points[0].gaBest!.cost;
      expect(calculateFareOptions(withTotal(gaBest)).bestOption.type).toBe('ga');
      expect(calculateFareOptions(withTotal(gaBest - 1)).bestOption.type).not.toBe('ga');
    });
  });

  describe('with a yearly budget', () => {
    // CHF 15588 of tickets in six months, for which the GA costs CHF 2190
    const halfYear = { trips: 3, cost: 200, durationMonths: 6 };
    const gaWithBudget = (additionalBudget: number | '', overrides = {}) => {
      const { gaTotal, gaMonthsUsed, gaTicketCosts, gaHalbtaxPrice } =
        calculateFareOptions(makeInputs({ routes: [halfYear], additionalBudget, ...overrides }));
      return { gaTotal, gaMonthsUsed, gaTicketCosts, gaHalbtaxPrice };
    };
    const annual = { gaTotal: 4095, gaMonthsUsed: undefined, gaTicketCosts: 0 };

    test('should add tickets for the rest of the year to the GA with monthly payment', () => {
      const result = calculateFareOptions(makeInputs({ routes: [halfYear], additionalBudget: 100 }));
      expect(result).toMatchObject({ gaTotal: 2240, gaMonthsUsed: 6, gaType: 'monthlyPayment', gaTicketCosts: 50 });
      expect(result.bestOption).toEqual({ type: 'ga', total: 2240 });
    });

    test('should use the annual GA when it is cheaper than the monthly GA with tickets', () => {
      // The monthly GA would cost 2190 + 4000, or 2190 + 195 + 2000 with a Halbtax
      const result = calculateFareOptions(makeInputs({ routes: [halfYear], additionalBudget: 8000 }));
      expect(result).toMatchObject({ gaTotal: 4095, gaMonthsUsed: undefined, gaType: 'annual' });
      expect(result.bestOption).toEqual({ type: 'ga', total: 4095 });
    });

    test('should switch to the annual GA when both cost the same', () => {
      // The monthly GA with a Halbtax costs 2190 + 195 + a quarter of the budget
      expect(gaWithBudget(6839)).toEqual({ gaTotal: 4094.75, gaMonthsUsed: 6, gaTicketCosts: 1709.75, gaHalbtaxPrice: 195 });
      expect(gaWithBudget(6840)).toEqual(annual);
      expect(gaWithBudget(6841)).toEqual(annual);
    });

    test('should add a Halbtax when it makes the tickets cheaper', () => {
      const result = calculateFareOptions(makeInputs({ routes: [halfYear], additionalBudget: 3000 }));
      // 2190 + 195 + 750, instead of 2190 + 1500 or the annual GA for 4095
      expect(result).toMatchObject({ gaTotal: 3135, gaMonthsUsed: 6, gaType: 'monthlyPayment', gaTicketCosts: 750, gaHalbtaxPrice: 195 });
      expect(result.bestOption).toEqual({ type: 'ga', total: 3135 });
    });

    test('should only add a Halbtax when it saves more than it costs', () => {
      expect(gaWithBudget(780)).toEqual({ gaTotal: 2580, gaMonthsUsed: 6, gaTicketCosts: 390 }); // a tie
      expect(gaWithBudget(784)).toEqual({ gaTotal: 2581, gaMonthsUsed: 6, gaTicketCosts: 196, gaHalbtaxPrice: 195 });
    });

    test('should charge the Halbtax price that applies to the user', () => {
      const tickets = { gaMonthsUsed: 6, gaTicketCosts: 750 };
      expect(gaWithBudget(3000, { isNewCustomer: false })).toEqual({ ...tickets, gaTotal: 3115, gaHalbtaxPrice: 175 });
      expect(gaWithBudget(3000, { age: 'jugend' })).toEqual({ ...tickets, gaTotal: 2432.5, gaHalbtaxPrice: 120 });
      expect(gaWithBudget(3000, { getFreeHalbtax: true })).toEqual({ ...tickets, gaTotal: 2940, gaHalbtaxPrice: 0 });
      expect(gaWithBudget(3000, { hasHundePass: true })).toEqual({ ...tickets, gaTotal: 3505, gaHalbtaxPrice: 195 });
    });

    test('should pay the full price for a budget entered at Halbtax price', () => {
      const halbtax = { additionalBudgetIsHalbtax: true };
      expect(gaWithBudget(100, halbtax)).toEqual({ gaTotal: 2290, gaMonthsUsed: 6, gaTicketCosts: 100 });
      expect(gaWithBudget(3419, halbtax)).toEqual({ gaTotal: 4094.5, gaMonthsUsed: 6, gaTicketCosts: 1709.5, gaHalbtaxPrice: 195 });
      expect(gaWithBudget(3420, halbtax)).toEqual(annual);
    });

    test('should need tickets for the months after the billed ones', () => {
      const gaFor1200 = (...durations: number[]) =>
        gaWithBudget(1200, { routes: durations.map((durationMonths, id) => ({ id, durationMonths })) });

      expect(gaFor1200(2)).toEqual({ gaTotal: 1625, gaMonthsUsed: 2, gaTicketCosts: 500, gaHalbtaxPrice: 195 }); // Two GAs for one month
      expect(gaFor1200(5)).toEqual({ gaTotal: 2685, gaMonthsUsed: 6, gaTicketCosts: 300, gaHalbtaxPrice: 195 }); // At least six months are billed
      expect(gaFor1200(7)).toEqual({ gaTotal: 3000, gaMonthsUsed: 7, gaTicketCosts: 250, gaHalbtaxPrice: 195 });
      expect(gaFor1200(11)).toEqual(annual); // 4015 + 100
    });

    test('should compare the GAs together with the tickets that each of them needs', () => {
      const gaFor = (durationMonths: number, additionalBudget: number, overrides = {}) =>
        gaWithBudget(additionalBudget, { routes: [{ durationMonths }], ...overrides });
      // 4 * 465 + two thirds of the budget, or 6 * 365 and half of it
      expect(gaFor(4, 100)).toEqual({ gaTotal: 1860 + 200 / 3, gaMonthsUsed: 4, gaTicketCosts: 200 / 3 });
      expect(gaFor(4, 600)).toEqual({ gaTotal: 2255, gaMonthsUsed: 4, gaTicketCosts: 200, gaHalbtaxPrice: 195 });
      // The six months cost CHF 330 more than four, and save a twelfth of the budget twice, at half price
      expect(gaFor(4, 3936)).toEqual({ gaTotal: 3367, gaMonthsUsed: 4, gaTicketCosts: 1312, gaHalbtaxPrice: 195 });
      expect(gaFor(4, 3960)).toEqual({ gaTotal: 3375, gaMonthsUsed: 6, gaTicketCosts: 990, gaHalbtaxPrice: 195 }); // a tie
      expect(gaFor(4, 6840)).toEqual(annual);
      // Children pay half of the budget anyway, and never need a Halbtax
      expect(gaFor(2, 1200, { age: 'kind' })).toEqual({ gaTotal: 1120, gaMonthsUsed: 2, gaTicketCosts: 500 });
    });

    test('should never be worth more months for the budget than the routes need', () => {
      const pricePerMonth = { kind: [310, 520], jugend: [310, 520], fuenfundzwanzig: [465, 730], erwachsene: [465, 730], senior: [465, 730], behinderung: [465, 730] };
      (Object.keys(pricePerMonth) as AgeGroup[]).forEach(age => [false, true].forEach(isFirstClass => {
        [500, 2000, 4000, 6000, 8000, 12000].forEach(additionalBudget => [1, 2, 3, 4].forEach(durationMonths => {
          const { gaTotal } = calculateFareOptions(makeInputs({ age, isFirstClass, additionalBudget, routes: [{ durationMonths }] }));
          const { halbtaxTicketCosts } = calculateFareOptions(makeInputs({ age, isFirstClass, additionalBudget, routes: [] }));
          [1, 2, 3, 4, 5].map(more => durationMonths + more).forEach(months => {
            const halbtax = age === 'kind' ? 0 : getHalbtaxPrice(age, true);
            const total = pricePerMonth[age][Number(isFirstClass)] * months + halbtax + halbtaxTicketCosts * (12 - months) / 12;
            expect(gaTotal).toBeLessThanOrEqual(total);
          });
        }));
      }));
    });

    test.each<[AgeGroup, number, number]>([
      ['jugend', 1612.5, 2540],
      ['fuenfundzwanzig', 1940, 3020],
      ['erwachsene', 2240, 3560],
      ['senior', 1820, 2840],
      ['behinderung', 1520, 2330]
    ])('should add the same tickets for %s in both classes', (age, second, first) => {
      expect(gaWithBudget(100, { age })).toEqual({ gaTotal: second, gaMonthsUsed: 6, gaTicketCosts: 50 });
      expect(gaWithBudget(100, { age, isFirstClass: true })).toEqual({ gaTotal: first, gaMonthsUsed: 6, gaTicketCosts: 50 });
    });

    test('should add tickets at half price for children, and never a Halbtax', () => {
      expect(gaWithBudget(100, { age: 'kind' })).toEqual({ gaTotal: 996.2, gaMonthsUsed: 6, gaTicketCosts: 25 });
      expect(gaWithBudget(100, { age: 'kind', isFirstClass: true })).toEqual({ gaTotal: 1630.7, gaMonthsUsed: 6, gaTicketCosts: 25 });
      expect(gaWithBudget(2000, { age: 'kind' })).toEqual({ gaTotal: 1471.2, gaMonthsUsed: 6, gaTicketCosts: 500 });
      expect(gaWithBudget(1000, { age: 'kind', additionalBudgetIsHalbtax: true })).toEqual({ gaTotal: 1471.2, gaMonthsUsed: 6, gaTicketCosts: 500 });
      // 971.20 + 808.80 costs as much as the annual GA, which needs no refund
      expect(gaWithBudget(3235.2, { age: 'kind' })).toEqual({ ...annual, gaTotal: 1780 });
      expect(gaWithBudget(3235, { age: 'kind' })).toMatchObject({ gaMonthsUsed: 6, gaTicketCosts: 808.75 });
    });

    test('should keep dog and bike passes apart from the tickets', () => {
      expect(gaWithBudget(100, { hasHundePass: true, hasVeloPass: true })).toMatchObject({ gaTotal: 2890, gaTicketCosts: 50 });
    });

    test('should not need tickets for a budget that ends with the longest route', () => {
      const sixMonths = { gaTotal: 2190, gaMonthsUsed: 6, gaHalbtaxPrice: undefined };
      expect(gaWithBudget(8000, { additionalBudgetFrequency: 'monthly' })).toMatchObject(sixMonths);
      expect(gaWithBudget(8000, { additionalBudgetFrequency: 'weekly' })).toMatchObject(sixMonths);
      expect(gaWithBudget(0)).toMatchObject(sixMonths);
      expect(gaWithBudget('')).toMatchObject(sixMonths);
      expect(gaWithBudget(-100)).toMatchObject(sixMonths);
      expect(gaWithBudget(0, { getFreeHalbtax: true })).toMatchObject(sixMonths);
    });

    test('should not use a GA for some months in the other input modes', () => {
      const twelveMonths = { gaTotal: 4095, gaMonthsUsed: undefined };
      expect(gaWithBudget(100, { inputMode: 'direct', yearlySpendingDirect: 5000 })).toMatchObject(twelveMonths);
      expect(gaWithBudget(100, { inputMode: 'pdf', pdfTotal: 5000 })).toMatchObject(twelveMonths);
    });
  });

  test('should use the annual GA when no duration is known', () => {
    const result = calculateFareOptions(makeInputs({ inputMode: 'direct', yearlySpendingDirect: 5000, routes: [{ durationMonths: 2 }] }));
    expect(result.gaTotal).toBe(4095);
    expect(result.gaType).toBe('annual');
  });
});

describe('GA Night', () => {
  const nightRoute = { trips: 2, cost: 30, isGANightEligible: true };
  const dayRoute = (cost: number) => ({ id: 2, trips: 10, cost, frequencyType: 'monthly' as const });

  test('should only be offered under 25, in 2nd class and for marked travel', () => {
    const offered = (overrides: Parameters<typeof makeInputs>[0]) =>
      gaNightOf(calculateFareOptions(makeInputs({ age: 'jugend', routes: [nightRoute], ...overrides }))) !== undefined;

    expect(offered({})).toBe(true);
    expect(offered({ age: 'kind' })).toBe(true);
    expect(offered({ age: 'fuenfundzwanzig' })).toBe(false);
    expect(offered({ age: 'erwachsene' })).toBe(false);
    expect(offered({ isFirstClass: true })).toBe(false);
    expect(offered({ routes: [{}] })).toBe(false);
    expect(offered({ inputMode: 'direct', yearlySpendingDirect: 1000 })).toBe(false);
    expect(offered({ routes: [{}], additionalBudget: 500, additionalBudgetIsGANight: true })).toBe(true);
    expect(offered({ routes: [{}], additionalBudget: 0, additionalBudgetIsGANight: true })).toBe(false);
  });

  test('should be enough when it covers all travel', () => {
    const result = calculateFareOptions(makeInputs({ age: 'jugend', routes: [nightRoute] }));
    expect(gaNightOf(result)).toEqual({ total: 99, complementary: null, nonCoveredCosts: 0 });
    expect(result.bestOption.type).toBe('ganight');
  });

  test('should pay little other travel at full price', () => {
    const result = calculateFareOptions(makeInputs({ age: 'jugend', routes: [nightRoute, dayRoute(1)] }));
    expect(gaNightOf(result)).toEqual({ total: 219, complementary: null, nonCoveredCosts: 120 });
  });

  test('should add a Halbtax for more other travel', () => {
    const inputs = makeInputs({ age: 'jugend', routes: [nightRoute, { ...dayRoute(10), trips: 5 }] });
    expect(gaNightOf(calculateFareOptions(inputs))).toEqual({
      total: 519, // 99 + 120 + 600 / 2
      complementary: 'halbtax',
      halbtaxPrice: 120,
      nonCoveredCosts: 300
    });
    expect(gaNightOf(calculateFareOptions({ ...inputs, isNewCustomer: false }))?.total).toBe(499);
    expect(gaNightOf(calculateFareOptions({ ...inputs, getFreeHalbtax: true }))?.total).toBe(399);
  });

  test('should add Halbtax Plus within the initial credit', () => {
    const result = calculateFareOptions(makeInputs({ age: 'jugend', routes: [nightRoute, dayRoute(15)] }));
    expect(gaNightOf(result)).toEqual({
      total: 819, // 99 + 120 + 600
      complementary: 'halbtaxplus',
      credit: 1000,
      halbtaxPrice: 120,
      halbtaxPlusCost: 600,
      coveredByCredit: 900,
      reloadCost: 0,
      reloadCount: 0,
      lastReloadRatio: 0,
      remainingCosts: 0
    });
  });

  test('should offer children the Halbtax Plus packages for youths, without a Halbtax', () => {
    const routes = [{ trips: 2, cost: 30, isGANightEligible: true }, { id: 2, trips: 1, cost: 60 }];
    const child = calculateFareOptions(makeInputs({ age: 'kind', routes }));
    const youth = calculateFareOptions(makeInputs({ age: 'jugend', routes }));
    expect(gaNightOf(child)).toMatchObject({
      complementary: 'halbtaxplus',
      credit: 2000,
      halbtaxPlusCost: 1125,
      halbtaxPrice: 0,
      total: 1224 // 99 + 1125 for tickets of CHF 1558.80
    });
    // The same package, with a Halbtax for CHF 120 that children neither need nor get
    expect(gaNightOf(youth)?.total).toBe(1344);
    expect(child.bestOption.type).toBe('ganight');
  });

  test('should reload Halbtax Plus or buy Halbtax tickets for the rest', () => {
    // CHF 1200 of Halbtax tickets, CHF 200 more than the smallest credit
    const inputs = makeInputs({ age: 'jugend', routes: [nightRoute, dayRoute(20)] });
    expect(gaNightOf(calculateFareOptions(inputs))).toMatchObject({
      total: 1019, // 99 + 120 + 600 + 200 of the deposit of a reload
      credit: 1000,
      reloadCount: 1,
      reloadCost: 200,
      lastReloadRatio: 0.2,
      remainingCosts: 0
    });
    expect(gaNightOf(calculateFareOptions({ ...inputs, allowHalbtaxPlusReload: false }))).toMatchObject({
      total: 1019, // 99 + 120 + 600 + 200
      credit: 1000,
      reloadCount: 0,
      reloadCost: 0,
      remainingCosts: 200
    });

    // CHF 3900 of Halbtax tickets, where the bonus of a reload saves money
    const more = makeInputs({ age: 'jugend', routes: [nightRoute, dayRoute(65)] });
    expect(gaNightOf(calculateFareOptions(more))).toMatchObject({ credit: 2000, total: 2469 }); // 99 + 120 + 2 * 1125
    expect(gaNightOf(calculateFareOptions({ ...more, allowHalbtaxPlusReload: false })))
      .toMatchObject({ credit: 3000, total: 2694 }); // 99 + 120 + 1575 + 900
  });

  test('should cover the additional budget only when it is marked', () => {
    const inputs = makeInputs({ age: 'jugend', routes: [nightRoute], additionalBudget: 100 });
    expect(gaNightOf(calculateFareOptions(inputs))?.total).toBe(199);
    expect(gaNightOf(calculateFareOptions({ ...inputs, additionalBudgetIsHalbtax: true }))?.total).toBe(299);
    expect(gaNightOf(calculateFareOptions({ ...inputs, additionalBudgetIsGANight: true }))?.total).toBe(99);
  });
});

describe('Streckenabo', () => {
  const estimate = (overrides: Parameters<typeof makeRoute>[0]) =>
    calculateFareOptions(makeInputs({ routes: [overrides ?? {}] })).streckenabos[0];

  test('should read the annual price from the price table', () => {
    const adults = getStreckenaboPrices('erwachsene', false);
    expect(calculateStreckenabo(6.6, adults)).toEqual({ annualPass: 639, isTariffPrice: true });
    expect(calculateStreckenabo(19.6, adults)).toEqual({ annualPass: 1710, isTariffPrice: true });
    expect(calculateStreckenabo(21.2, adults)).toEqual({ annualPass: 1782, isTariffPrice: true });
    expect(calculateStreckenabo(152, adults)).toEqual({ annualPass: 6111, isTariffPrice: true });
    // In proportion between two rows, and the first or the last row outside the table
    expect(calculateStreckenabo(20, adults)).toEqual({ annualPass: expect.closeTo(1728, 6), isTariffPrice: false });
    expect(calculateStreckenabo(20.4, adults)).toEqual({ annualPass: expect.closeTo(1746, 6), isTariffPrice: false });
    expect(calculateStreckenabo(0, adults)).toEqual({ annualPass: 639, isTariffPrice: false });
    expect(calculateStreckenabo(500, adults)).toEqual({ annualPass: 6111, isTariffPrice: false });
  });

  test('should use the shorter distance of the pass to and from Geneva airport', () => {
    // Bern - Genève-Aéroport. A pass for the distance of the ticket would cost CHF 5049
    const airport = { trips: 5, cost: 122, isGenevaAirport: true };
    expect(estimate(airport)).toMatchObject({ annualPrice: 4869, price: 4869, isTariffPrice: true, isInValidRange: true, shorterDistancePrice: undefined });
    expect(estimate({ ...airport, isGenevaAirport: false })).toMatchObject({ annualPrice: 5049, isTariffPrice: true });
    expect(estimate({ ...airport, cost: 61, isHalbtaxPrice: true })).toMatchObject({ annualPrice: 4869, isTariffPrice: true });
    // Lausanne: CHF 328 a month at SBB. The ticket price is also the one for a shorter pass
    expect(estimate({ ...airport, cost: 60, durationMonths: 2 })).toMatchObject({ monthlyCost: 328, price: 656, shorterDistancePrice: 640 });
    // Cheaper than a ticket from Genève, so it is not from this tariff
    expect(estimate({ ...airport, cost: 8 })).toMatchObject({ isTariffPrice: false, isInValidRange: false, validRange: { min: 13.2, max: 158 } });
  });

  test('should have the longest pass for a ticket of up to 260 km to and from Geneva airport', () => {
    const longest = { trips: 5, cost: 158, isGenevaAirport: true };
    expect(estimate(longest)).toMatchObject({ annualPrice: 6111, price: 6111, isTariffPrice: true, isInValidRange: true, shorterDistancePrice: undefined });
    expect(estimate({ ...longest, cost: 79, isHalbtaxPrice: true })).toMatchObject({ annualPrice: 6111, isTariffPrice: true, isInValidRange: true });
    // An estimate between the passes for 231-240 and 241-250 km
    expect(estimate({ ...longest, cost: 155 })).toMatchObject({ annualPrice: 6021, isTariffPrice: false, isInValidRange: true });
    // 261-270 km would need a pass for 251-260 km
    expect(estimate({ ...longest, cost: 162 })).toMatchObject({ isTariffPrice: false, isInValidRange: false });
    // Other routes end at a ticket for 250 km
    expect(estimate({ ...longest, isGenevaAirport: false })).toMatchObject({ isTariffPrice: false, isInValidRange: false, validRange: { min: 6.6, max: 152 } });
    const [firstClass] = calculateFareOptions(makeInputs({ isFirstClass: true, routes: [{ ...longest, cost: 270 }] })).streckenabos;
    expect(firstClass).toMatchObject({ annualPrice: 10089, isTariffPrice: true, isInValidRange: true, validRange: { min: 22.8, max: 270 } });
  });

  test('should only change the price of the route to Geneva airport', () => {
    const routes = [{ trips: 5, cost: 60, isGenevaAirport: true }, { id: 2, trips: 5, cost: 14.8 }];
    const { streckenabos, options, yearlySpendingFull } = calculateFareOptions(makeInputs({ routes }));
    expect(streckenabos.map(streckenabo => streckenabo.price)).toEqual([2952, 1404]);
    expect(options.find(option => option.type === 'streckenabo')).toMatchObject({ total: 2952 + 1404 });
    // Tickets cost the same as for every other route
    expect(yearlySpendingFull).toBeCloseTo(5 * 51.96 * 74.8, 6);
  });

  test('should tell every ticket price of the tariff from the prices around it', () => {
    ([['erwachsene', false], ['jugend', false], ['erwachsene', true]] as const).forEach(([age, isFirstClass]) => {
      const prices = getStreckenaboPrices(age, isFirstClass);
      const at = (cost: number, isHalbtaxPrice = false) =>
        calculateFareOptions(makeInputs({ age, isFirstClass, routes: [{ cost, isHalbtaxPrice, durationMonths: 1 }] })).streckenabos[0];
      prices.forEach(({ roundTrip, annualPass }) => {
        const exact = { isTariffPrice: true, isInValidRange: true, annualPrice: annualPass };
        expect(at(roundTrip)).toMatchObject(exact);
        expect(Number.isInteger(at(roundTrip).price)).toBe(true); // The monthly pass
        // Half of it with a Halbtax, but for 1-4 km the lowest reduced price
        expect(at(roundTrip === 6.6 ? 3.4 : roundTrip / 2, true)).toMatchObject(exact);
        // The sum of two single tickets, with the error of the binary fractions
        expect(at(roundTrip + 1e-12)).toMatchObject(exact);
        expect(at(roundTrip - 1e-12)).toMatchObject(exact);
        expect(at(roundTrip + 0.1).isTariffPrice).toBe(false);
        expect(at(roundTrip - 0.1).isTariffPrice).toBe(false);
      });
    });
  });

  // Prices on sbb.ch on 23 December 2026: round trip at full price, monthly and annual pass
  test.each<[string, Parameters<typeof makeInputs>[0], number, number, number]>([
    ['Saxon - Riddes', {}, 6.6, 71, 639],
    ['Sion - Sierre', {}, 14.8, 156, 1404],
    ['Martigny - Sion', {}, 23.2, 206, 1854],
    ['Luzern - Zürich HB', {}, 56, 328, 2952],
    ['Basel SBB - Bern', {}, 88, 443, 3987],
    ['Basel SBB - Bern, young people', { age: 'jugend' }, 88, 322, 2898],
    ['Basel SBB - Bern, 1st class', { isFirstClass: true }, 150, 731, 6579],
    ['Bern - Zürich HB', {}, 112, 521, 4689]
  ])('should find the price that SBB charges: %s', (_, settings, cost, monthly, annual) => {
    const at = (durationMonths: number) => calculateFareOptions(makeInputs({ ...settings, routes: [{ cost, durationMonths }] })).streckenabos[0];
    expect(at(1)).toMatchObject({ isTariffPrice: true, price: monthly, monthlyCost: monthly });
    expect(at(12)).toMatchObject({ isTariffPrice: true, price: annual, annualPrice: annual });
  });

  // Riddes - Ardon has 5-6 km and Sion - Ardon 7-8 km. SBB charges CHF 765 and CHF 900
  test.each<[string, Parameters<typeof makeInputs>[0], number, number, number]>([
    ['adults', {}, 8, 765, 900],
    ['young people', { age: 'jugend' }, 8, 558, 657],
    ['1st class', { isFirstClass: true }, 13.6, 1269, 1485]
  ])('should know both passes for 5-8 km and count the higher price: %s', (_, settings, cost, shorter, longer) => {
    const at = (durationMonths: number) => calculateFareOptions(makeInputs({ ...settings, routes: [{ cost, durationMonths }] })).streckenabos[0];
    expect(at(12)).toMatchObject({ isTariffPrice: true, annualPrice: longer, price: longer, shorterDistancePrice: shorter });
    expect(at(6)).toMatchObject({ isTariffPrice: true, annualPrice: longer, price: longer / 9 * 6, shorterDistancePrice: shorter / 9 * 6 });
    // No other ticket price has two passes
    [cost - 0.2, cost + 0.2, 20].forEach(other =>
      expect(calculateFareOptions(makeInputs({ ...settings, routes: [{ cost: other }] })).streckenabos[0].shorterDistancePrice).toBeUndefined()
    );
  });

  // Round trip at full price and annual passes for adults and young people, in 2nd class
  test.each([
    [10, 1051.2, 765], [20, 1728, 1255.5], [35, 2358.75, 1718.25], [50, 2808, 2043]
  ])('should estimate a 2nd class pass for a round trip at CHF %d', (cost, adults, youth) => {
    expect(estimate({ cost })).toMatchObject({ annualPrice: expect.closeTo(adults, 6), isInValidRange: true });
    const [young] = calculateFareOptions(makeInputs({ age: 'jugend', routes: [{ cost }] })).streckenabos;
    expect(young).toMatchObject({ annualPrice: expect.closeTo(youth, 6), isInValidRange: true });
  });

  test('should cost a twelfth of the annual price per month', () => {
    expect(estimate({ cost: 20 }).monthlyCost).toBeCloseTo(1728 / 12, 6);
  });

  describe('compared with the other options', () => {
    const estimateFor = (route: Parameters<typeof makeRoute>[0], settings: Parameters<typeof makeInputs>[0] = {}) =>
      calculateFareOptions(makeInputs({ ...settings, routes: [route ?? {}] })).streckenabos[0];

    test('should not be worthwhile when tickets at full price cost less', () => {
      expect(estimateFor({ trips: 1, durationMonths: 1 })).toMatchObject({
        price: expect.closeTo(192, 6), isInValidRange: true, isWorthwhile: false, alternatives: { bestOption: { type: 'none', total: expect.closeTo(86.6, 6) } }
      });
    });

    test('should not be worthwhile when tickets with a Halbtax cost less', () => {
      const result = estimateFor({ trips: 3, durationMonths: 6 });
      // Less than the tickets at full price for CHF 1558.80, but more than 195 + 779.40
      expect(result.price).toBeCloseTo(1152, 6);
      expect(result.alternatives.noAboTotal).toBeCloseTo(1558.8, 6);
      expect(result).toMatchObject({ isWorthwhile: false, alternatives: { bestOption: { type: 'halbtax', total: expect.closeTo(974.4, 6) } } });
    });

    test('should not be worthwhile when Halbtax Plus costs less', () => {
      // The pass costs CHF 1728. The packages for CHF 2000: 195 + 1500, and what exceeds the credit
      expect(estimateFor({ trips: 3.9 })).toMatchObject({
        isWorthwhile: false, alternatives: { bestOption: { type: 'halbtaxplus', credit: 2000, total: expect.closeTo(1721.44, 6) } }
      });
      expect(estimateFor({ trips: 4 })).toMatchObject({
        isWorthwhile: true, alternatives: { bestOption: { type: 'halbtaxplus', credit: 2000, total: expect.closeTo(1773.4, 6) } }
      });
    });

    test('should take the price of the Halbtax from the settings', () => {
      // CHF 1747.42 for a new customer, CHF 20 less with the loyalty price and CHF 195 less for a free Halbtax
      expect(estimateFor({ trips: 3.95 }).isWorthwhile).toBe(true);
      expect(estimateFor({ trips: 3.95 }, { isNewCustomer: false }).isWorthwhile).toBe(false);
      expect(estimateFor({ trips: 5 }, { getFreeHalbtax: true }).alternatives.bestOption.total).toBeCloseTo(2098, 6);
      expect(estimateFor({ trips: 4 }, { getFreeHalbtax: true }).isWorthwhile).toBe(false);
    });

    // The last distance where the pass costs less than the GA, and the next one. T650 (section 4.2.2) mentions this case
    test.each<[string, Parameters<typeof makeInputs>[0], [number, number], [number, number], number]>([
      ['adults in 2nd class', {}, [92, 4068], [94, 4158], 4095], // 131-135 and 136-140 km
      ['adults in 1st class', { isFirstClass: true }, [158, 6714], [160, 6867], 6770],
      ['children', { age: 'kind' }, [36, 1737], [38.4, 1782], 1780] // 40-42 and 43-45 km
    ])('should not be worthwhile when the GA costs less: %s', (_, settings, [near, nearPrice], [far, farPrice], ga) => {
      expect(estimateFor({ trips: 10, cost: near }, settings)).toMatchObject({ price: nearPrice, isWorthwhile: true });
      expect(estimateFor({ trips: 10, cost: far }, settings)).toMatchObject({
        price: farPrice, isInValidRange: true, isWorthwhile: false, alternatives: { bestOption: { type: 'ga', total: ga }, gaMonthsUsed: undefined }
      });
    });

    test('should count the GA for a short time', () => {
      const far = { trips: 10, durationMonths: 6 };
      expect(estimateFor({ ...far, cost: 62 })).toMatchObject({ price: expect.closeTo(2112, 6), isWorthwhile: true });
      // 6 * 365, and six months are also the shortest time for it
      expect(estimateFor({ ...far, cost: 66 })).toMatchObject({
        price: expect.closeTo(2208, 6), isWorthwhile: false, alternatives: { bestOption: { type: 'ga', total: 2190 }, gaMonthsUsed: 6 }
      });
      expect(estimateFor({ ...far, cost: 66, durationMonths: 3 })).toMatchObject({ isWorthwhile: true, alternatives: { gaTotal: 1395 } });
      // Above CHF 465 a month, for example CHF 507 for this distance, GAs for one month cost less
      expect(estimateFor({ ...far, cost: 112, durationMonths: 3 })).toMatchObject({
        isWorthwhile: false, alternatives: { bestOption: { type: 'ga', total: 1395 }, gaType: 'oneMonth', gaMonthsUsed: 3 }
      });
    });

    test('should count the GA Night for a route that it covers', () => {
      const route = { trips: 5 };
      expect(estimateFor(route, { age: 'jugend' }).isWorthwhile).toBe(true);
      expect(estimateFor({ ...route, isGANightEligible: true }, { age: 'jugend' })).toMatchObject({
        isWorthwhile: false, alternatives: { bestOption: { type: 'ganight', total: 99 } }
      });
    });

    test('should only count what the route itself costs', () => {
      const route = makeRoute({ trips: 4 });
      const alone = calculateFareOptions(makeInputs({ routes: [route] })).streckenabos[0];
      expect(alone).toMatchObject({ isBestForRoute: true, isWorthwhile: true });
      const others = makeInputs({
        routes: [{ id: 2, trips: 10, cost: 90 }, route], additionalBudget: 5000, hasHundePass: true, hasVeloPass: true
      });
      expect(calculateFareOptions(others).bestOption.type).toBe('ga');
      // Next to the GA for the other travel nobody needs the pass
      expect(calculateFareOptions(others).streckenabos[1]).toEqual({ ...alone, isWorthwhile: false });
    });

    test('should cost nothing without any trips', () => {
      expect(estimateFor({ trips: '' })).toMatchObject({ isWorthwhile: false, alternatives: { bestOption: { type: 'none', total: 0 } } });
    });
  });

  test('should cost as much as nine monthly passes for a year', () => {
    // T650, section 4.1.7. CHF 1728 for a year are CHF 192 for a month
    const oneMonth = estimate({ trips: 5, cost: 20, durationMonths: 1 });
    expect(oneMonth.annualPrice).toBeCloseTo(1728, 6);
    expect(oneMonth.monthlyCost).toBeCloseTo(192, 6);
    expect(oneMonth.price).toBeCloseTo(192, 6);
    expect(estimate({ trips: 5, cost: 20, durationMonths: 6 }).price).toBeCloseTo(192 * 6, 6);
    expect(estimate({ trips: 5, cost: 20, durationMonths: 12 }).price).toBeCloseTo(1728, 6);
  });

  test('should never cost more than the annual pass', () => {
    expect(estimate({ cost: 20, durationMonths: 8 })).toMatchObject({ price: expect.closeTo(192 * 8, 6), isAnnualPass: false });
    // Nine monthly passes cost the same as the annual one, which is valid for longer
    [9, 10, 11, 12].forEach(durationMonths =>
      expect(estimate({ cost: 20, durationMonths })).toMatchObject({ price: expect.closeTo(1728, 6), isAnnualPass: true })
    );
  });

  test('should compare the pass and the other options for the duration of the route', () => {
    const isWorthwhile = (trips: number, durationMonths: number) => estimate({ trips, cost: 20, durationMonths }).isWorthwhile;
    // Monthly passes for CHF 192 and tickets for CHF 173.20 a month
    [1, 3, 6, 8, 9, 12].forEach(durationMonths => expect(isWorthwhile(2, durationMonths)).toBe(false));
    // Tickets for CHF 346.40 a month. A Halbtax costs the same for any time, so it takes a few months to pay off. The
    // annual pass costs no more than nine monthly ones, so it wins again in the end
    [1, 3, 12].forEach(durationMonths => expect(isWorthwhile(4, durationMonths)).toBe(true));
    [6, 8, 9].forEach(durationMonths => expect(isWorthwhile(4, durationMonths)).toBe(false));
  });

  describe('for young people', () => {
    const estimateFor = (settings: Parameters<typeof makeInputs>[0], overrides: Parameters<typeof makeRoute>[0] = {}) =>
      calculateFareOptions(makeInputs({ ...settings, routes: [{ trips: 2, cost: 20, ...overrides }] })).streckenabos[0];

    // T650, sections 2.1.2 and 4.2.1: prices of their own for everyone from 6 to 24.99 years, in 2nd class only
    test.each<[AgeGroup, boolean, number]>([
      ['kind', false, 1255.5],
      ['jugend', false, 1255.5],
      ['fuenfundzwanzig', false, 1728],
      ['erwachsene', false, 1728],
      ['senior', false, 1728],
      ['behinderung', false, 1728],
      // 1st class ticket for CHF 20: 11-12 km, which is CHF 1908 for the pass
      ['kind', true, 1908],
      ['jugend', true, 1908],
      ['erwachsene', true, 1908]
    ])('should charge "%s" (1st class: %s) CHF %d for a year', (age, isFirstClass, annualPrice) => {
      expect(estimateFor({ age, isFirstClass }).annualPrice).toBeCloseTo(annualPrice, 6);
      expect(estimateFor({ age, isFirstClass }).price).toBeCloseTo(annualPrice, 6);
      expect(estimateFor({ age, isFirstClass }).monthlyCost).toBeCloseTo(annualPrice / 12, 6);
      // The same share for the monthly pass
      expect(estimateFor({ age, isFirstClass }, { durationMonths: 1 }).price).toBeCloseTo(annualPrice / 9, 6);
      expect(estimateFor({ age, isFirstClass }, { durationMonths: 6 }).price).toBeCloseTo(annualPrice * 6 / 9, 6);
    });

    test('should compare the tickets with the price for young people', () => {
      // Halbtax Plus for CHF 1259.87, for adults CHF 1714.83. The pass costs CHF 1255.50, CHF 1908 in 1st class and CHF 1728 for adults
      expect(estimateFor({ age: 'jugend' }, { trips: 3.9 }).isWorthwhile).toBe(true);
      expect(estimateFor({ age: 'jugend', isFirstClass: true }, { trips: 3.9 }).isWorthwhile).toBe(false);
      expect(estimateFor({ age: 'fuenfundzwanzig' }, { trips: 3.9 }).isWorthwhile).toBe(false);
    });
  });

  // T650 (edition 13.12.2026), section 2.1.2: the pass for young people goes by age alone
  describe('for travellers with disabilities', () => {
    const estimateFor = (settings: Parameters<typeof makeInputs>[0], overrides: Parameters<typeof makeRoute>[0] = {}) =>
      calculateFareOptions(makeInputs({ age: 'behinderung', ...settings, routes: [{ trips: 2, cost: 20, ...overrides }] })).streckenabos[0];

    test('should charge the price for young people under 25', () => {
      expect(estimateFor({ isUnder25: true })).toMatchObject({ annualPrice: expect.closeTo(1255.5, 6), price: expect.closeTo(1255.5, 6) });
      expect(estimateFor({ isUnder25: true }, { durationMonths: 1 }).price).toBeCloseTo(1255.5 / 9, 6);
      // Halbtax Plus for CHF 1259.87
      expect(estimateFor({ isUnder25: true }, { trips: 3.9 }).isWorthwhile).toBe(true);
    });

    test('should charge the price for adults from 25 years on and in 1st class', () => {
      expect(estimateFor({ isUnder25: false }, { trips: 3.9 })).toMatchObject({ annualPrice: expect.closeTo(1728, 6), isWorthwhile: false });
      expect(estimateFor({ isUnder25: true, isFirstClass: true }).annualPrice).toBe(1908);
    });

    test('should not change anything for the other groups', () => {
      (['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior'] as AgeGroup[]).forEach(age =>
        [false, true].forEach(isFirstClass => {
          const inputs = makeInputs({ age, isFirstClass, routes: [{ trips: 3, cost: 25 }], additionalBudget: 500 });
          expect(calculateFareOptions({ ...inputs, isUnder25: true })).toEqual(calculateFareOptions(inputs));
        })
      );
    });
  });

  describe('in 1st class', () => {
    const estimateFirstClass = (overrides: Parameters<typeof makeRoute>[0]) =>
      calculateFareOptions(makeInputs({ isFirstClass: true, routes: [overrides ?? {}] })).streckenabos[0];

    // Distance, round trip in 1st class (T601, section 11), annual pass in 1st class (T650, section 4.2.1), 13.12.2026
    const tariff: [string, number, number][] = [
      ['1-4 km', 11.2, 1062], ['9-10 km', 16.4, 1701], ['11-12 km', 20, 1908], ['13-14 km', 22.8, 2115],
      ['19-20 km', 30.8, 2709], ['31-33 km', 49.2, 3483], ['34-36 km', 53.2, 3654], ['61-64 km', 85.2, 4635],
      ['97-100 km', 124, 5688], ['146-150 km', 170, 7164], ['241-250 km', 260, 10089]
    ];

    test.each(tariff)('should charge the price of the tariff for %s', (_, cost, annualPrice) => {
      expect(estimateFirstClass({ cost })).toMatchObject({ annualPrice, price: annualPrice, isInValidRange: true });
      // A monthly pass costs a ninth (T650, section 4.1.7)
      expect(estimateFirstClass({ cost, durationMonths: 1 }).price).toBeCloseTo(annualPrice / 9, 6);
      expect(estimateFirstClass({ cost: cost / 2, isHalbtaxPrice: true }).annualPrice).toBeCloseTo(annualPrice, 6);
    });

    test('should rise with the price of the ticket and never fall below the lowest price', () => {
      expect(estimateFirstClass({ cost: 11 }).annualPrice).toBe(1062);
      expect(estimateFirstClass({ cost: 35 }).annualPrice).toBeCloseTo(2884.5, 6); // Halfway between CHF 33.60 and 36.40
      let previous = 1062;
      for (let cost = 12; cost <= 260; cost++) {
        const { annualPrice } = estimateFirstClass({ cost });
        expect(annualPrice).toBeGreaterThan(previous);
        previous = annualPrice;
      }
    });

    test('should compare the pass with the 1st class tickets', () => {
      // Tickets for CHF 2556.43 and a pass for CHF 3483. In 2nd class it would cost CHF 2781
      expect(estimateFirstClass({ trips: 1, cost: 49.2 }).isWorthwhile).toBe(false);
      // A pass for CHF 1908, and tickets for CHF 5196, which cost CHF 2143.50 with Halbtax Plus
      expect(estimateFirstClass({ trips: 5, cost: 20 }).isWorthwhile).toBe(true);
    });
  });

  test('should use the full price for routes entered at Halbtax price', () => {
    const result = estimate({ trips: 5, cost: 10, isHalbtaxPrice: true });
    expect(result.annualPrice).toBeCloseTo(1728, 6);
    expect(result.isWorthwhile).toBe(true);
  });

  // Lowest and highest price of a round trip for 1 to 250 km, T601 (edition 13.12.2026), section 11
  test.each<[string, AgeGroup, boolean, number, number]>([
    ['2nd class', 'erwachsene', false, 6.6, 152],
    ['young people in 2nd class', 'jugend', false, 6.6, 152],
    ['1st class', 'erwachsene', true, 11.2, 260]
  ])('should be valid for all distances of the tariff: %s', (_, age, isFirstClass, min, max) => {
    const at = (overrides: Parameters<typeof makeRoute>[0]) =>
      calculateFareOptions(makeInputs({ age, isFirstClass, routes: [{ trips: 10, ...overrides }] })).streckenabos[0];
    expect(at({ cost: min - 0.1 })).toMatchObject({ validRange: { min, max }, isInValidRange: false, isWorthwhile: false });
    expect(at({ cost: min })).toMatchObject({ isInValidRange: true, isWorthwhile: true });
    expect(at({ cost: max })).toMatchObject({ isInValidRange: true, isWorthwhile: false }); // The GA costs less
    expect(at({ cost: max + 0.1 })).toMatchObject({ isInValidRange: false, isWorthwhile: false });
    // The limits are full prices
    expect(at({ cost: max / 2, isHalbtaxPrice: true }).isInValidRange).toBe(true);
    expect(at({ cost: max / 2 + 1, isHalbtaxPrice: true }).isInValidRange).toBe(false);
  });

  test('should estimate the pass for long distances', () => {
    const [adult, young, firstClass] = [{}, { age: 'jugend' as const }, { isFirstClass: true }].map(settings =>
      calculateFareOptions(makeInputs({ ...settings, routes: [{ cost: 100 }] })).streckenabos[0].annualPrice
    );
    // 146-150 km in 2nd class and 73-76 km in 1st class
    expect([adult, young, firstClass]).toEqual([4338, 3150, 4995]);
    // Halfway between 151-160 km and 161-170 km
    expect(estimate({ cost: 109 }).annualPrice).toBeCloseTo((4518 + 4689) / 2, 6);
  });

  test('should keep the whole route, and only exist for routes', () => {
    const route = { ...makeRoute(), name: 'Commute' };
    expect(calculateFareOptions({ ...makeInputs(), routes: [route] }).streckenabos[0].route).toBe(route);
    expect(calculateFareOptions(makeInputs({ inputMode: 'direct', routes: [{}] })).streckenabos).toEqual([]);
  });
});

describe('Streckenabo for some routes and another option for the rest', () => {
  const calculate = (overrides: Parameters<typeof makeInputs>[0]) => {
    const results = calculateFareOptions(makeInputs(overrides));
    const option = results.options.find(o => o.type === 'streckenabo');
    return { ...results, option: option?.type === 'streckenabo' ? option : undefined };
  };
  const routeIds = (option: StreckenaboOption | undefined) => option?.passes.map(pass => pass.route.id);
  /** Martigny - Sion: tickets for CHF 6027.36 a year, a pass for CHF 1854 or CHF 206 a month */
  const commute = { trips: 5, cost: 23.2 };
  /** Longer than the tariff has passes for: CHF 4800 a year */
  const far = { id: 9, trips: 2, cost: 200, frequencyType: 'monthly' as const };

  test('should need nothing else without other travel', () => {
    const { option, bestOption } = calculate({ routes: [commute] });
    expect(option).toMatchObject({ total: 1854, rest: { type: 'none', total: 0 }, restCosts: 0, isEstimate: false });
    expect(option?.passes).toMatchObject([{ route: { id: 1 }, price: 1854, isAnnualPass: true, isTariffPrice: true }]);
    expect(bestOption).toBe(option);
  });

  test.each<[number, string, number]>([
    [100, 'none', 100],
    [1000, 'halbtax', 195 + 500],
    [3000, 'halbtaxplus', 195 + 800 + 500]
  ])('should pay for a budget of CHF %d in the cheapest way', (additionalBudget, type, restCosts) => {
    const { option, bestOption, options } = calculate({ routes: [commute], additionalBudget });
    expect(option).toMatchObject({ rest: { type }, restCosts: expect.closeTo(restCosts, 6), total: expect.closeTo(1854 + restCosts, 6) });
    expect(bestOption).toBe(option);
    options.filter(other => other !== option).forEach(other => expect(other.total).toBeGreaterThan(option!.total));
  });

  test('should use a GA Night for travel that it covers', () => {
    const { option } = calculate({ age: 'jugend', routes: [commute, { ...far, isGANightEligible: true }], additionalBudget: 100 });
    // CHF 100 of tickets next to it
    expect(option).toMatchObject({ rest: { type: 'ganight', gaNightDetails: { complementary: null, nonCoveredCosts: 100 } }, restCosts: 199 });
    // The GA Night for the route with the pass is no use for the other travel
    const other = calculate({ age: 'jugend', routes: [{ ...commute, isGANightEligible: true }, far] });
    expect(other.option?.rest.type).toBe('halbtaxplus');
    expect(other.bestOption.type).toBe('ganight');
  });

  test('should only have passes for the routes where they save money', () => {
    const seldom = { id: 2, trips: 1, cost: 56, frequencyType: 'monthly' as const };
    const { option, bestOption } = calculate({ routes: [commute, seldom, far] });
    expect(routeIds(option)).toEqual([1]);
    // Half of CHF 672 and CHF 4800 is CHF 2736: a package for CHF 2100 costs less than one for CHF 1500 and the other CHF 736
    expect(option).toMatchObject({ rest: { type: 'halbtaxplus', credit: 3000 }, restCosts: expect.closeTo(195 + 2100, 6) });
    expect(bestOption.type).toBe('ga'); // CHF 4095 instead of CHF 4149

    const both = calculate({ routes: [commute, { id: 2, trips: 5, cost: 14.8 }] });
    expect(routeIds(both.option)).toEqual([1, 2]);
    expect(both.option).toMatchObject({ total: 1854 + 1404, restCosts: 0 });
    expect(both.bestOption).toBe(both.option);
  });

  test('should never include a GA', () => {
    const { option, bestOption } = calculate({ routes: [commute], additionalBudget: 50000 });
    expect(option?.rest.type).toBe('halbtaxplus');
    expect(bestOption).toEqual({ type: 'ga', total: 4095 });
  });

  test('should offer the cheapest combination even when it is not the best option', () => {
    const { option, options, bestOption } = calculate({ routes: [{ trips: 1, cost: 14.8 }] });
    expect(option).toMatchObject({ total: 1404 });
    expect(options[options.length - 1]).toBe(option);
    expect(bestOption.type).toBe('halbtax');
  });

  test('should not exist without a route that the tariff has a pass for', () => {
    expect(calculate({ routes: [{ trips: 5, cost: 4 }, far] }).option).toBeUndefined();
    expect(calculate({ additionalBudget: 5000 }).option).toBeUndefined();
    // The other input modes ignore the routes
    expect(calculate({ routes: [commute], inputMode: 'direct', yearlySpendingDirect: 6000 }).option).toBeUndefined();
    expect(calculate({ routes: [commute], inputMode: 'pdf', pdfTotal: 6000 }).option).toBeUndefined();
  });

  test('should prefer the simpler option on a tie', () => {
    // A month of tickets for exactly as much as the pass, and a bit more
    const month = { cost: 23.2, durationMonths: 1, frequencyType: 'monthly' as const };
    const tie = { ...month, trips: 206 / 23.2 };
    const { option, bestOption, streckenabos } = calculate({ routes: [tie] });
    expect(option?.total).toBe(206);
    expect(bestOption).toMatchObject({ type: 'none', total: expect.closeTo(206, 6) });
    expect(streckenabos[0]).toMatchObject({ isWorthwhile: false, isBestForRoute: false });
    expect(calculate({ routes: [{ ...tie, trips: 9 }] }).bestOption.type).toBe('streckenabo');
    // Fifteen trips cost CHF 142 more than the pass. For the other route it makes no difference
    expect(routeIds(calculate({ routes: [tie, { ...month, id: 2, trips: 15 }] }).option)).toEqual([2]);
  });

  test('should be an estimate when the tariff has no price for one of its passes', () => {
    const estimated = { id: 2, trips: 5, cost: 20 };
    expect(calculate({ routes: [commute] }).option?.isEstimate).toBe(false);
    expect(calculate({ routes: [estimated] }).option?.isEstimate).toBe(true);
    expect(calculate({ routes: [commute, estimated] }).option).toMatchObject({ passes: [{ isTariffPrice: true }, { isTariffPrice: false }], isEstimate: true });
    // Without the pass its price does not count
    expect(calculate({ routes: [commute, { ...estimated, trips: 0.5 }] }).option).toMatchObject({ passes: [{ route: { id: 1 } }], isEstimate: false });
  });

  test('should keep the duration of a weekly budget', () => {
    const { option } = calculate({ routes: [{ ...commute, durationMonths: 6 }], additionalBudget: 10, additionalBudgetFrequency: 'weekly' });
    // CHF 10 for 25.98 weeks, although no other route lasts that long
    expect(option).toMatchObject({ rest: { type: 'none' }, restCosts: expect.closeTo(259.8, 6), total: expect.closeTo(206 * 6 + 259.8, 6) });
  });

  test('should take the full price of a route from its price with a Halbtax', () => {
    const full = calculate({ routes: [commute], additionalBudget: 1000 });
    const reduced = calculate({ routes: [{ ...commute, cost: 11.6, isHalbtaxPrice: true }], additionalBudget: 1000 });
    expect(reduced.option?.total).toBe(full.option?.total);
    expect(reduced.option?.isEstimate).toBe(false);
  });

  test('should follow the age and the class', () => {
    const [youthPass] = getStreckenaboPrices('jugend', false).filter(price => price.roundTrip === 23.2);
    expect(youthPass.annualPass).toBeLessThan(1854);
    // Children pay half for the other travel without a Halbtax
    const child = calculate({ age: 'kind', routes: [commute], additionalBudget: 1000 });
    expect(child.option).toMatchObject({ rest: { type: 'none' }, total: youthPass.annualPass + 500 });
    // Young people with a disability buy the same pass, and the Halbtax for young people
    const disability = calculate({ age: 'behinderung', isUnder25: true, routes: [commute], additionalBudget: 1000 });
    expect(disability.option).toMatchObject({ rest: { type: 'halbtax' }, total: youthPass.annualPass + 120 + 500 });
    // In 1st class, CHF 23.20 is no price of the tariff
    expect(calculate({ age: 'jugend', isFirstClass: true, routes: [commute] }).option?.isEstimate).toBe(true);
  });

  test('should count dog and bike passes once', () => {
    const { option } = calculate({ routes: [commute], additionalBudget: 1000, hasHundePass: true, hasVeloPass: true });
    expect(option).toMatchObject({ restCosts: expect.closeTo(695, 6), total: expect.closeTo(1854 + 695 + 370 + 280, 6) });
  });

  test('should only try the ten routes where a pass saves the most', () => {
    // Every pass for CHF 156 costs much less than the tickets
    const routes = Array.from({ length: 12 }, (_, index) => ({ id: index + 1, trips: 100 - index, cost: 14.8, durationMonths: 1, frequencyType: 'monthly' as const }));
    const { option } = calculate({ routes });
    expect(routeIds(option)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(option?.total).toBeCloseTo(1560 + 195 + 800 + ((90 + 89) * 7.4 - 1000), 6);
  });

  describe('in the break-even points', () => {
    test('should have none for a GA that never costs less', () => {
      expect(breakEvenFor({ routes: [commute] })).toMatchObject({ gaBest: null, isGABest: false });
      // From 136 km on, the pass costs more than the GA
      expect(breakEvenFor({ routes: [{ trips: 5, cost: 94 }] }).gaBest).not.toBeNull();
    });

    test('should have none for a Halbtax that never costs less', () => {
      // CHF 206 for a month, not much more than the Halbtax alone
      expect(breakEvenFor({ routes: [{ ...commute, durationMonths: 1 }] })).toMatchObject({ halbtaxBest: null, gaBest: null });
      expect(breakEvenFor({ routes: [commute] }).halbtaxBest?.cost).toBe(391);
    });

    test('should count the pass next to other travel', () => {
      const routes = [commute, far];
      const { currentCosts, gaBest, isGABest } = breakEvenFor({ routes });
      expect(currentCosts).toBeCloseTo(6027.36 + 4800, 6);
      expect(isGABest).toBe(false);
      const bestAt = (cost: number) =>
        calculate({ routes: routes.map(route => ({ ...route, trips: route.trips * cost / currentCosts })) }).bestOption.type;
      expect(bestAt(gaBest!.cost)).toBe('ga');
      expect(bestAt(gaBest!.cost - 1)).toBe('streckenabo');
    });
  });
});

describe('Break-even points', () => {
  const settings: SubscriptionSettings = {
    age: 'erwachsene',
    isUnder25: false,
    isFirstClass: false,
    isNewCustomer: true,
    getFreeHalbtax: false,
    allowHalbtaxPlusReload: true
  };

  test.each<[string, Partial<SubscriptionSettings>, number]>([
    ['adult', {}, 9801],
    ['adult without reloads', { allowHalbtaxPlusReload: false }, 9601],
    ['adult with loyalty price', { isNewCustomer: false }, 9841],
    ['adult with a free Halbtax', { getFreeHalbtax: true }, 10191],
    ['adult in 1st class', { isFirstClass: true }, 18551],
    ['youth', { age: 'jugend' }, 9011],
    ['senior', { age: 'senior' }, 8131]
  ])('should find the lowest travel cost at which the GA wins: %s', (_, overrides, expected) => {
    const current = { ...settings, ...overrides };
    const bestAt = (yearlySpendingDirect: number) =>
      calculateFareOptions(makeInputs({ ...current, inputMode: 'direct', yearlySpendingDirect })).bestOption.type;

    expect(findBreakEvenPoint('ga', makeInputs(current))).toBe(expected);
    expect(bestAt(expected)).toBe('ga');
    expect(bestAt(expected - 1)).not.toBe('ga');
  });

  test.each<[string, Partial<SubscriptionSettings>, number]>([
    ['adult', {}, 391],
    ['adult without reloads', { allowHalbtaxPlusReload: false }, 391],
    ['adult with loyalty price', { isNewCustomer: false }, 351],
    ['adult with a free Halbtax', { getFreeHalbtax: true }, 1],
    ['adult in 1st class', { isFirstClass: true }, 391],
    ['youth', { age: 'jugend' }, 241]
  ])('should find the lowest travel cost at which the Halbtax wins: %s', (_, overrides, expected) => {
    const inputs = makeInputs({ ...overrides, inputMode: 'direct' });
    const bestAt = (yearlySpendingDirect: number) => calculateFareOptions({ ...inputs, yearlySpendingDirect }).bestOption.type;

    expect(findBreakEvenPoint('halbtax', inputs)).toBe(expected);
    expect(bestAt(expected)).toBe('halbtax');
    expect(bestAt(expected - 1)).not.toBe('halbtax');
  });

  test('should return null when the GA never wins in the range', () => {
    expect(findBreakEvenPoint('ga', makeInputs(settings), 5000)).toBeNull();
  });

  test('should use the monthly GA for travel that does not last all year', () => {
    // CHF 5845.50 of tickets in six months, for which the GA costs CHF 2190
    const inputs = makeInputs({ routes: [{ trips: 1, cost: 225, durationMonths: 6 }] });
    expect(calculateFareOptions(inputs).bestOption).toEqual({ type: 'ga', total: 2190 });
    expect(breakEvenFor(inputs)).toMatchObject({
      currentCosts: expect.closeTo(5845.5, 6),
      gaBest: { cost: 4991, percentReached: expect.closeTo(117.12, 2) },
      isGABest: true
    });

    // The point is the same for less of the same travel
    const lessTravel = breakEvenFor({ routes: [{ trips: 0.8, cost: 225, durationMonths: 6 }] });
    expect(lessTravel).toMatchObject({ gaBest: { cost: 4991 }, isGABest: false });
  });

  test('should count the tickets that a monthly GA needs for a yearly budget', () => {
    // The routes make up what the yearly budget of CHF 1000 leaves
    const withTotal = (total: number) => makeInputs({
      routes: [{ trips: 1, cost: (total - 1000) / 6, frequencyType: 'monthly', durationMonths: 6 }],
      additionalBudget: 1000
    });

    // From here 195 + 2100 + the Halbtax tickets above CHF 3000 exceeds 2190 + 195 + 250
    const gaBest = 6681;
    expect(breakEvenFor(withTotal(9000))).toMatchObject({ gaVsTickets: { cost: 2635 }, gaBest: { cost: gaBest }, isGABest: true });
    expect(breakEvenFor(withTotal(5000))).toMatchObject({ gaVsTickets: { cost: 2635 }, gaBest: { cost: gaBest }, isGABest: false });
    expect(calculateFareOptions(withTotal(gaBest)).bestOption.type).toBe('ga');
    expect(calculateFareOptions(withTotal(gaBest - 1)).bestOption.type).not.toBe('ga');
  });

  test('should keep the share of travel that a GA Night covers', () => {
    const nightRoute = { trips: 1, cost: 300, isGANightEligible: true };
    const dayRoute = { id: 2, trips: 1, cost: 300 };

    // The GA Night covers everything, so more travel never makes the GA worth it
    expect(breakEvenFor({ age: 'jugend', routes: [nightRoute] })).toMatchObject({ gaBest: null, isGABest: false });

    // A third of the travel needs other tickets, and both the costs of CHF 46764 and the point are beyond the usual range
    expect(breakEvenFor({ age: 'jugend', routes: [{ ...nightRoute, trips: 2 }, dayRoute] })).toMatchObject({
      gaBest: { cost: 26437 }, // 99 + 120 + 2 * 1125 + what a sixth of it exceeds CHF 4000 by is more than CHF 2875
      isGABest: true
    });
  });

  test('should not be at 100% before a point is reached', () => {
    const percentAt = (yearlySpendingDirect: number, overrides = {}) => {
      const points = breakEvenFor({ inputMode: 'direct', yearlySpendingDirect, ...overrides });
      const percent = (point: { percentReached: number } | null) => Math.round(point!.percentReached);
      return {
        halbtaxVsTickets: percent(points.halbtaxVsTickets),
        gaVsTickets: percent(points.gaVsTickets),
        halbtaxBest: percent(points.halbtaxBest),
        gaBest: percent(points.gaBest),
        isGABest: points.isGABest
      };
    };

    // The GA wins above CHF 9800, which is shown as CHF 9801
    expect(percentAt(9700)).toMatchObject({ gaBest: 99, isGABest: false });
    expect(percentAt(9780)).toMatchObject({ gaBest: 99, isGABest: false });
    expect(percentAt(9800)).toMatchObject({ gaBest: 99, isGABest: false });
    expect(percentAt(9800.5)).toMatchObject({ gaBest: 100, isGABest: true });
    expect(percentAt(9801)).toMatchObject({ gaBest: 100, isGABest: true });
    expect(percentAt(9940)).toMatchObject({ gaBest: 101, isGABest: true });

    expect(percentAt(4094)).toMatchObject({ gaVsTickets: 99 });
    expect(percentAt(4095)).toMatchObject({ gaVsTickets: 100 });
    expect(percentAt(389)).toMatchObject({ halbtaxVsTickets: 99, halbtaxBest: 99 });
    expect(percentAt(390)).toMatchObject({ halbtaxVsTickets: 100, halbtaxBest: 99 });
    expect(percentAt(390.5)).toMatchObject({ halbtaxVsTickets: 100, halbtaxBest: 100 });
  });

  test('should keep the exact share further below a point', () => {
    expect(breakEvenFor({ inputMode: 'direct', yearlySpendingDirect: 4900.5 }).gaBest?.percentReached).toBe(50);
    expect(breakEvenFor({ inputMode: 'direct', yearlySpendingDirect: 0 }).gaBest?.percentReached).toBe(0);
  });

  test('should return null when the Halbtax never wins', () => {
    // A GA Night with full-price tickets always beats it when half of the travel is at night
    const routes = [{ isGANightEligible: true }, { id: 2 }];
    expect(findBreakEvenPoint('halbtax', makeInputs({ age: 'jugend', routes }))).toBeNull();
  });
});
