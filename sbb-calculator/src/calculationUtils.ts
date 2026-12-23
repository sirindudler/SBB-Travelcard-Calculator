import {
  AgeGroup,
  HalbtaxPlusOption,
  STRECKENABO_MONTHS_PER_ANNUAL_PRICE,
  bikePrices,
  dogPrices,
  firstClassStreckenaboPrices,
  getAgeGroupWithoutDisability,
  getGANightPrice,
  getGAPrice,
  getHalbtaxPlusOptions,
  getHalbtaxPrice,
  getMonthlyGAPrice,
  getStreckenaboShare,
  getTicketShare,
  isGANightEligible,
  isHalbtaxAvailable
} from './pricing';

/** Average weeks per month. Twelve months count as 51.96 weeks. */
const WEEKS_PER_MONTH = 4.33;

/** The monthly GA has a minimum contract of six months. */
const MIN_GA_MONTHS = 6;

/** Full price of a round trip for which the Streckenabo is estimated, in CHF. */
const STRECKENABO_MIN_COST = 4;
const STRECKENABO_MAX_COST = 50;

export type InputMode = 'simple' | 'direct' | 'pdf';
export type BudgetFrequency = 'weekly' | 'monthly' | 'yearly';

export interface Route {
  id: number;
  /** Round trips per week or month. Empty while the user clears the field. */
  trips: number | '';
  /** CHF per round trip. Empty while the user clears the field. */
  cost: number | '';
  /** The price is already reduced: with a Halbtax, or the price for children. Otherwise it is the full price for adults. */
  isHalbtaxPrice: boolean;
  durationMonths: number;
  frequencyType: 'weekly' | 'monthly';
  isGANightEligible: boolean;
}

/** Travel the user enters. Only the fields of the active input mode count. */
export interface TravelInputs<R extends Route = Route> {
  inputMode: InputMode;
  // Mode 'simple': routes plus a budget for all other travel
  routes: R[];
  additionalBudget: number | '';
  additionalBudgetFrequency: BudgetFrequency;
  additionalBudgetIsHalbtax: boolean;
  additionalBudgetIsGANight: boolean;
  // Mode 'direct'
  yearlySpendingDirect: number | '';
  directIsHalbtaxPrice: boolean;
  // Mode 'pdf'
  pdfTotal: number | null;
  pdfIsHalbtaxPrice: boolean;
}

/** Settings that decide what each subscription costs. */
export interface SubscriptionSettings {
  age: AgeGroup;
  /** 16 to 24 years. Only counts for travellers with disabilities, because the other groups say how old they are. */
  isUnder25: boolean;
  isFirstClass: boolean;
  isNewCustomer: boolean;
  getFreeHalbtax: boolean;
  allowHalbtaxPlusReload: boolean;
}

/** What decides the price of tickets without a subscription */
type TicketInputs = TravelInputs & Pick<SubscriptionSettings, 'age'>;

export interface CalculationInputs<R extends Route = Route> extends TravelInputs<R>, SubscriptionSettings {
  hasHundePass: boolean;
  hasVeloPass: boolean;
}

export interface HalbtaxPlusDetails {
  credit: number;
  cost: number;
  total: number;
  coveredByCredit: number;
  remainingCosts: number;
  reloadCount: number;
  reloadCost: number;
  halbtaxTicketsAfterCredit: number;
  lastReloadUsage: number;
  lastReloadRatio: number;
  effectiveCost: number;
  refundAmount: number;
}

/** GA Night plus the cheapest way to pay for travel it does not cover. */
export type GANightDetails =
  | { total: number; complementary: null; nonCoveredCosts: number }
  | { total: number; complementary: 'halbtax'; halbtaxPrice: number; nonCoveredCosts: number }
  | {
      total: number;
      complementary: 'halbtaxplus';
      credit: number;
      halbtaxPrice: number;
      halbtaxPlusCost: number;
      coveredByCredit: number;
      reloadCost: number;
      reloadCount: number;
      /** 1 when the last reload is used up completely, 0 without reloads. */
      lastReloadRatio: number;
      remainingCosts: number;
    };

export type SubscriptionOption =
  | { type: 'none'; total: number }
  | { type: 'halbtax'; total: number }
  | { type: 'halbtaxplus'; total: number; credit: number; details: HalbtaxPlusDetails }
  | { type: 'ganight'; total: number; gaNightDetails: GANightDetails }
  | { type: 'ga'; total: number };

export interface StreckenaboEstimate<R extends Route = Route> {
  route: R;
  annualPrice: number;
  /** Price of a monthly pass, or a twelfth of the annual price for a route of a whole year */
  monthlyCost: number;
  /** Price for the duration of the route: monthly passes, or the annual pass when it costs no more */
  price: number;
  isAnnualPass: boolean;
  isWorthwhile: boolean;
  isInValidRange: boolean;
}

export interface CalculationResults<R extends Route = Route> {
  /** Tickets without a subscription: at full price, for children at half price */
  yearlySpendingFull: number;
  /** The same tickets at half price. Children pay it without a Halbtax. */
  halbtaxTicketCosts: number;
  noAboTotal: number;
  /** Null for children, who cannot buy a Halbtax */
  halbtaxTotal: number | null;
  halbtaxPlusOptions: HalbtaxPlusDetails[];
  /** Includes `gaTicketCosts` and `gaHalbtaxPrice` */
  gaTotal: number;
  /** Billed months, set only when the monthly GA is cheaper than the annual one. */
  gaMonthsUsed?: number;
  gaIsMonthlyPricing: boolean;
  /** Tickets for the part of a yearly budget outside the billed months. 0 with the annual GA. */
  gaTicketCosts: number;
  /** Set only when a Halbtax makes these tickets cheaper, so that they cost half. 0 when the Halbtax is free. */
  gaHalbtaxPrice?: number;
  streckenabos: StreckenaboEstimate<R>[];
  options: SubscriptionOption[];
  bestOption: SubscriptionOption;
}

/** Costs from which a subscription pays off, and how far the user is towards them. */
export interface BreakEvenPoint {
  cost: number;
  /** At most 99 before the point is reached, at least 100 from there on */
  percentReached: number;
}

export interface BreakEvenPoints {
  /** The user's travel costs, which the points are compared with */
  currentCosts: number;
  /** From here a subscription costs less than tickets without one. Null for children, who cannot buy a Halbtax. */
  halbtaxVsTickets: BreakEvenPoint | null;
  gaVsTickets: BreakEvenPoint;
  /** From here a subscription is the best of all options. Null when it never is. */
  halbtaxBest: BreakEvenPoint | null;
  gaBest: BreakEvenPoint | null;
  isGABest: boolean;
}

const cheapest = <T extends { total: number }>(options: T[]): T =>
  options.reduce((best, current) => (current.total < best.total ? current : best));

/** Cleared fields and negative amounts count as zero. */
const toAmount = (value: number | '' | null): number =>
  typeof value === 'number' && value > 0 ? value : 0;

const longestDuration = (routes: Route[]): number =>
  routes.length > 0 ? Math.max(...routes.map(route => toAmount(route.durationMonths))) : 12;

/**
 * Cost of a route over its duration, at the price the user entered
 */
export function calculateRouteCost(route: Route): number {
  const trips = toAmount(route.trips);
  const cost = toAmount(route.cost);
  const durationMonths = toAmount(route.durationMonths);
  return route.frequencyType === 'weekly'
    ? trips * cost * (durationMonths * WEEKS_PER_MONTH)
    : trips * cost * durationMonths;
}

/**
 * Cost of the additional travel budget, at the price the user entered.
 * A weekly or monthly budget runs as long as the longest route.
 */
export function calculateAdditionalBudgetCost(
  { routes, additionalBudget, additionalBudgetFrequency }:
    Pick<TravelInputs, 'routes' | 'additionalBudget' | 'additionalBudgetFrequency'>
): number {
  if (typeof additionalBudget !== 'number' || !(additionalBudget > 0)) {
    return 0;
  }
  switch (additionalBudgetFrequency) {
    case 'weekly':
      return additionalBudget * (longestDuration(routes) * WEEKS_PER_MONTH);
    case 'monthly':
      return additionalBudget * longestDuration(routes);
    case 'yearly':
      return additionalBudget;
  }
}

const toFullPrice = (amount: number, isHalbtaxPrice: boolean): number =>
  isHalbtaxPrice ? amount * 2 : amount;

/** What the same tickets cost without a subscription */
const toTicketCosts = (amount: number, isHalbtaxPrice: boolean, age: AgeGroup): number =>
  toFullPrice(amount, isHalbtaxPrice) * getTicketShare(age);

/** What the tickets of a route cost without a subscription, over its duration */
export const calculateRouteTicketCosts = (route: Route, age: AgeGroup): number =>
  toTicketCosts(calculateRouteCost(route), route.isHalbtaxPrice, age);

const ticketCostsOfRoutes = (routes: Route[], age: AgeGroup): number =>
  routes.reduce((total, route) => total + calculateRouteTicketCosts(route, age), 0);

const ticketCostsOfBudget = (inputs: TicketInputs): number =>
  toTicketCosts(calculateAdditionalBudgetCost(inputs), inputs.additionalBudgetIsHalbtax, inputs.age);

/**
 * Calculate travel costs without any subscription, for the entered duration
 */
export function calculateYearlySpending(inputs: TicketInputs): number {
  switch (inputs.inputMode) {
    case 'simple':
      return ticketCostsOfRoutes(inputs.routes, inputs.age) + ticketCostsOfBudget(inputs);
    case 'direct':
      return toTicketCosts(toAmount(inputs.yearlySpendingDirect), inputs.directIsHalbtaxPrice, inputs.age);
    case 'pdf':
      return toTicketCosts(toAmount(inputs.pdfTotal), inputs.pdfIsHalbtaxPrice, inputs.age);
  }
}

/**
 * Calculate ticket costs with Halbtax discount from the costs at full price.
 * Prices entered as Halbtax prices are doubled in the full price, so half of it is right for them too.
 */
export function calculateHalbtaxTicketCosts(fullPrice: number): number {
  return fullPrice / 2;
}

/**
 * Costs at half price, from the costs without a subscription. Children pay half price anyway,
 * and nothing reduces it further: a Halbtax gives the same half price (T654, edition 13.12.2026, section 5.1.1.2).
 */
const toHalfPriceCosts = (ticketCosts: number, age: AgeGroup): number =>
  isHalbtaxAvailable(age) ? calculateHalbtaxTicketCosts(ticketCosts) : ticketCosts;

/** Travel costs without a subscription */
interface TravelCosts {
  total: number;
  /** The part that a GA Night does not cover. Null when no travel is marked as covered by it. */
  outsideGANight: number | null;
}

function getTravelCosts(inputs: TicketInputs): TravelCosts {
  const { age, inputMode, routes, additionalBudgetIsGANight } = inputs;
  const total = calculateYearlySpending(inputs);
  if (inputMode !== 'simple') {
    return { total, outsideGANight: null };
  }

  const budgetCosts = ticketCostsOfBudget(inputs);
  const isUsed = routes.some(route => route.isGANightEligible) || (budgetCosts > 0 && additionalBudgetIsGANight);
  return {
    total,
    outsideGANight: isUsed
      ? Math.max(0, ticketCostsOfRoutes(routes.filter(route => !route.isGANightEligible), age)
        + (additionalBudgetIsGANight ? 0 : budgetCosts))
      : null
  };
}

/**
 * Map age groups to Halbtax Plus categories
 */
export function getHalbtaxPlusCategory(ageGroup: AgeGroup): 'jugend' | 'erwachsene' | null {
  switch (ageGroup) {
    // Children need no Halbtax for it, and it pays for their tickets at half price.
    // Source: Alliance SwissPass T658 (edition 13.12.2026, sections 2.1.7, 2.3.2 and 2.6.9)
    case 'kind':           // 6-16 years -> jugend category
    case 'jugend':         // 16-25 years -> jugend category
      return 'jugend';
    case 'fuenfundzwanzig': // 25 years -> erwachsene category
    case 'erwachsene':      // 26-64/65 years -> erwachsene category
    case 'senior':          // 64+/65+ years -> erwachsene category
    // T658 (edition 13.12.2026, section 2.1.7) goes by age alone: under 25, travellers with disabilities count as jugend
    case 'behinderung':     // disability -> erwachsene category
      return 'erwachsene';
    default:
      return null;
  }
}

function getHalbtaxPlusPackages(ageGroup: AgeGroup): HalbtaxPlusOption[] {
  const category = getHalbtaxPlusCategory(ageGroup);
  return category ? Object.values(getHalbtaxPlusOptions(category)) : [];
}

/**
 * Cost of reloading a Halbtax Plus package until it covers `remainingCosts`.
 * The last reload is billed in proportion to how much of it is used.
 */
function calculateReloads(remainingCosts: number, { credit, cost }: HalbtaxPlusOption) {
  const reloadCount = Math.ceil(remainingCosts / credit);
  const lastReloadUsage = remainingCosts % credit || credit;
  const lastReloadRatio = lastReloadUsage / credit;
  const reloadCost = (reloadCount - 1) * cost + cost * lastReloadRatio;
  return { reloadCount, reloadCost, lastReloadUsage, lastReloadRatio };
}

const NO_RELOADS = { reloadCount: 0, reloadCost: 0, lastReloadUsage: 0, lastReloadRatio: 0 };

/**
 * Calculate Halbtax Plus options with reload logic
 */
export function calculateHalbtaxPlusOptions(
  age: AgeGroup,
  halbtaxTicketCosts: number,
  halbtaxPrice: number,
  allowHalbtaxPlusReload: boolean,
  additionalPassCosts: number = 0
): HalbtaxPlusDetails[] {
  return getHalbtaxPlusPackages(age).map(option => {
    const { credit, cost } = option;

    if (halbtaxTicketCosts <= credit) {
      // All costs covered by the initial credit. SBB refunds the part of the
      // customer's own deposit that was not used, but not the bonus. Up to the price
      // of the package it costs exactly as much as the tickets, a tie with the plain Halbtax.
      const effectiveCost = Math.min(halbtaxTicketCosts, cost);
      const refundAmount = cost - effectiveCost;
      return {
        credit,
        cost,
        total: effectiveCost + halbtaxPrice + additionalPassCosts,
        coveredByCredit: halbtaxTicketCosts,
        remainingCosts: 0,
        halbtaxTicketsAfterCredit: 0,
        ...NO_RELOADS,
        effectiveCost,
        refundAmount
      };
    }

    // More costs than the initial credit: reload, or pay the rest with regular Halbtax tickets
    const remainingCosts = halbtaxTicketCosts - credit;
    const reloads = allowHalbtaxPlusReload ? calculateReloads(remainingCosts, option) : NO_RELOADS;
    const halbtaxTicketsAfterCredit = allowHalbtaxPlusReload ? 0 : remainingCosts;
    return {
      credit,
      cost,
      total: cost + halbtaxPrice + (reloads.reloadCost + halbtaxTicketsAfterCredit) + additionalPassCosts,
      coveredByCredit: credit,
      remainingCosts,
      halbtaxTicketsAfterCredit,
      ...reloads,
      effectiveCost: cost,
      refundAmount: 0
    };
  });
}

interface GACosts {
  total: number;
  monthsUsed?: number;
  ticketCosts: number;
  halbtaxPrice?: number;
}

/**
 * Compare the annual GA with the monthly GA. Monthly billing only applies to
 * routes, because the other input modes have no duration. A yearly budget is
 * travel spread evenly over the year, so the monthly GA also needs tickets for
 * the months it does not cover, at the usual price or at half price with a Halbtax.
 */
function calculateGA(inputs: CalculationInputs, halbtaxPrice: number): GACosts {
  const annual: GACosts = { total: getGAPrice(inputs.age, inputs.isFirstClass), ticketCosts: 0 };
  if (inputs.inputMode !== 'simple') {
    return annual;
  }

  const monthsUsed = Math.max(longestDuration(inputs.routes), MIN_GA_MONTHS);
  const monthlyPrice = getMonthlyGAPrice(inputs.age, inputs.isFirstClass) * monthsUsed;
  const ticketCosts = inputs.additionalBudgetFrequency === 'yearly'
    ? ticketCostsOfBudget(inputs) * (12 - monthsUsed) / 12
    : 0;
  const halbtaxTicketCosts = calculateHalbtaxTicketCosts(ticketCosts);

  // On a tie the first variant wins, so simpler variants come first
  return cheapest<GACosts>([
    annual,
    { total: monthlyPrice + ticketCosts, monthsUsed, ticketCosts },
    ...(isHalbtaxAvailable(inputs.age)
      ? [{ total: monthlyPrice + halbtaxPrice + halbtaxTicketCosts, monthsUsed, ticketCosts: halbtaxTicketCosts, halbtaxPrice }]
      : [])
  ]);
}

/**
 * GA Night with the cheapest way to pay for travel outside its hours.
 * Null when the user cannot buy it or marked no travel as covered by it.
 */
function calculateGANight(
  { age, isUnder25, isFirstClass, allowHalbtaxPlusReload }: SubscriptionSettings,
  ticketCosts: number | null,
  halbtaxPrice: number,
  additionalPassCosts: number
): GANightDetails | null {
  // It is for everyone from 6 to 24.99 years, also with disabilities (T654, edition 13.12.2026, section 6.1.1)
  const ageGroup = getAgeGroupWithoutDisability(age, isUnder25);
  if (ticketCosts === null || !isGANightEligible(ageGroup, isFirstClass)) {
    return null;
  }

  const halbtaxCosts = toHalfPriceCosts(ticketCosts, age);
  const gaNightPrice = getGANightPrice();

  const withTickets: GANightDetails = {
    total: gaNightPrice + ticketCosts + additionalPassCosts,
    complementary: null,
    nonCoveredCosts: ticketCosts
  };
  if (ticketCosts === 0) {
    return withTickets;
  }

  const withHalbtax: GANightDetails = {
    total: gaNightPrice + halbtaxPrice + halbtaxCosts + additionalPassCosts,
    complementary: 'halbtax',
    halbtaxPrice,
    nonCoveredCosts: halbtaxCosts
  };

  const withHalbtaxPlus = getHalbtaxPlusPackages(ageGroup).map((option): GANightDetails => {
    const coveredByCredit = Math.min(halbtaxCosts, option.credit);
    const remainingCosts = halbtaxCosts - coveredByCredit;
    const reloads = remainingCosts > 0 && allowHalbtaxPlusReload
      ? calculateReloads(remainingCosts, option)
      : NO_RELOADS;
    const ticketsAfterCredit = allowHalbtaxPlusReload ? 0 : remainingCosts;
    return {
      total: gaNightPrice + halbtaxPrice + option.cost + additionalPassCosts + (reloads.reloadCost + ticketsAfterCredit),
      complementary: 'halbtaxplus',
      credit: option.credit,
      halbtaxPrice,
      halbtaxPlusCost: option.cost,
      coveredByCredit,
      reloadCost: reloads.reloadCost,
      reloadCount: reloads.reloadCount,
      lastReloadRatio: reloads.lastReloadRatio,
      remainingCosts: ticketsAfterCredit
    };
  });

  return cheapest([withTickets, ...(isHalbtaxAvailable(age) ? [withHalbtax] : []), ...withHalbtaxPlus]);
}

/**
 * Estimate the annual Streckenabo price for adults in 2nd class from the full price of a round trip.
 * Linear regression, valid for CHF 4 to 50 with an accuracy of about 5-10%.
 *
 * Known problem: against the price tables of T601 (section 11) and T650 (section 4.2.1), both of 13.12.2026, that
 * accuracy only holds for the price of a single trip. For the round trip the result is about 35% too high on average.
 */
export function calculateStreckenabo(roundTripPrice: number): number {
  return Math.max(0, 173.5 * roundTripPrice - 2.44 * Math.pow(roundTripPrice, 2));
}

/**
 * Estimate the annual Streckenabo price for adults in 1st class from the full 1st class price of a round trip.
 * Reads it from the price tables of the tariff, and interpolates for prices between two distance zones. The formula
 * for 2nd class cannot be used: a 1st class ticket costs 1.70 times as much as one in 2nd class (T601, section 10.1.2),
 * but a 1st class pass only 1.65 times as much (T650, section 4.1.2).
 */
export function calculateFirstClassStreckenabo(roundTripPrice: number): number {
  const zones = firstClassStreckenaboPrices;
  const next = zones.findIndex(zone => zone.roundTrip >= roundTripPrice);
  if (next === 0) {
    return zones[0].annualPass;
  }
  if (next === -1) {
    return zones[zones.length - 1].annualPass; // Above the range for which there is an estimate
  }
  const [from, to] = [zones[next - 1], zones[next]];
  const share = (roundTripPrice - from.roundTrip) / (to.roundTrip - from.roundTrip);
  return from.annualPass + share * (to.annualPass - from.annualPass);
}

function estimateStreckenabo<R extends Route>(
  route: R,
  { age, isUnder25, isFirstClass }: SubscriptionSettings
): StreckenaboEstimate<R> {
  const fullCost = toFullPrice(toAmount(route.cost), route.isHalbtaxPrice);
  const adultPrice = isFirstClass ? calculateFirstClassStreckenabo(fullCost) : calculateStreckenabo(fullCost);
  // T650 (edition 13.12.2026, section 2.1.2) has the groups from 6 to 24.99 and from 25 years, and none for disabilities
  const annualPrice = adultPrice * getStreckenaboShare(getAgeGroupWithoutDisability(age, isUnder25), isFirstClass);
  const durationMonths = toAmount(route.durationMonths);
  const isAnnualPass = durationMonths >= STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  const monthlyPrice = annualPrice / STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  const price = isAnnualPass ? annualPrice : monthlyPrice * durationMonths;
  const ticketCosts = toTicketCosts(calculateRouteCost(route), route.isHalbtaxPrice, age);
  const isInValidRange = fullCost >= STRECKENABO_MIN_COST && fullCost <= STRECKENABO_MAX_COST;
  return {
    route,
    annualPrice,
    monthlyCost: durationMonths >= 12 ? annualPrice / 12 : monthlyPrice,
    price,
    isAnnualPass,
    // Both for the duration of the route
    isWorthwhile: isInValidRange && price < ticketCosts,
    isInValidRange
  };
}

/**
 * 0 when it is free, and for children, who do not have one. The Halbtax for young people is for everyone from 16 to
 * 24.99 years, also with disabilities (T654, edition 13.12.2026, sections 5.3.2.1 and 13.2.2).
 */
const getHalbtaxCost = ({ age, isUnder25, isNewCustomer, getFreeHalbtax }: SubscriptionSettings): number => {
  const ageGroup = getAgeGroupWithoutDisability(age, isUnder25);
  return getFreeHalbtax || !isHalbtaxAvailable(ageGroup) ? 0 : getHalbtaxPrice(ageGroup, isNewCustomer);
};

/** No subscription includes the dog or bike pass, so every option pays for them */
const getAdditionalPassCosts = ({ hasHundePass, hasVeloPass }: CalculationInputs): number =>
  (hasHundePass ? dogPrices.annualPass : 0) + (hasVeloPass ? bikePrices.annualPass : 0);

/**
 * Main calculation function. Other `travelCosts` than those of the inputs answer what
 * would be best for more or less of the same travel.
 */
export function calculateFareOptions<R extends Route>(
  inputs: CalculationInputs<R>,
  travelCosts: TravelCosts = getTravelCosts(inputs)
): CalculationResults<R> {
  const { age, allowHalbtaxPlusReload } = inputs;

  const yearlySpendingFull = travelCosts.total;
  const halbtaxTicketCosts = toHalfPriceCosts(yearlySpendingFull, age);
  const halbtaxPrice = getHalbtaxCost(inputs);
  const additionalPassCosts = getAdditionalPassCosts(inputs);

  const noAboTotal = yearlySpendingFull + additionalPassCosts;
  const halbtaxTotal = isHalbtaxAvailable(age) ? halbtaxTicketCosts + halbtaxPrice + additionalPassCosts : null;
  const halbtaxPlusOptions = calculateHalbtaxPlusOptions(
    getAgeGroupWithoutDisability(age, inputs.isUnder25),
    halbtaxTicketCosts,
    halbtaxPrice,
    allowHalbtaxPlusReload,
    additionalPassCosts
  );
  const gaNight = calculateGANight(inputs, travelCosts.outsideGANight, halbtaxPrice, additionalPassCosts);
  const ga = calculateGA(inputs, halbtaxPrice);
  const gaTotal = ga.total + additionalPassCosts;

  // On a tie the first option wins, so simpler options come first
  const options: SubscriptionOption[] = [
    { type: 'none', total: noAboTotal },
    ...(halbtaxTotal !== null ? [{ type: 'halbtax' as const, total: halbtaxTotal }] : []),
    ...halbtaxPlusOptions.map((details): SubscriptionOption => ({
      type: 'halbtaxplus',
      total: details.total,
      credit: details.credit,
      details
    })),
    ...(gaNight ? [{ type: 'ganight' as const, total: gaNight.total, gaNightDetails: gaNight }] : []),
    { type: 'ga', total: gaTotal }
  ];

  return {
    yearlySpendingFull,
    halbtaxTicketCosts,
    noAboTotal,
    halbtaxTotal,
    halbtaxPlusOptions,
    gaTotal,
    gaMonthsUsed: ga.monthsUsed,
    gaIsMonthlyPricing: ga.monthsUsed !== undefined,
    gaTicketCosts: ga.ticketCosts,
    gaHalbtaxPrice: ga.halbtaxPrice,
    streckenabos: inputs.inputMode === 'simple' ? inputs.routes.map(route => estimateStreckenabo(route, inputs)) : [],
    options,
    bestOption: cheapest(options)
  };
}

/**
 * Savings of the best option over no subscription, in percent. Without any costs there is nothing to save.
 */
export function calculateSavingsPercent({ noAboTotal, bestOption }: CalculationResults): number {
  return noAboTotal > 0 ? (1 - bestOption.total / noAboTotal) * 100 : 0;
}

/**
 * Find the lowest annual travel cost, in whole CHF, at which a subscription is
 * the best option. Runs the main calculation for more or less of the user's own
 * travel, with the same GA and the same share of GA Night travel. The GA keeps its
 * tickets for the yearly budget, so only travel on the routes changes. The range
 * includes the user's costs, so a subscription that is best for them has a point.
 *
 * The binary search assumes that the subscription stays the best option above
 * that point. This holds for the GA. The Halbtax is only the best option in a
 * band, because Halbtax Plus overtakes it, so that search goes franc by franc.
 */
export function findBreakEvenPoint(
  targetType: 'halbtax' | 'ga',
  inputs: CalculationInputs,
  maxCost: number = Math.max(20000, Math.ceil(calculateYearlySpending(inputs))),
  precision: number = 10
): number | null {
  const { total, outsideGANight } = getTravelCosts(inputs);
  const shareOutsideGANight = outsideGANight !== null && total > 0 ? outsideGANight / total : null;
  const isBestAt = (annualTravelCost: number): boolean =>
    calculateFareOptions(inputs, {
      total: annualTravelCost,
      outsideGANight: shareOutsideGANight === null ? null : annualTravelCost * shareOutsideGANight
    }).bestOption.type === targetType;

  if (targetType === 'halbtax') {
    // Once its tickets cost more than the smallest Halbtax Plus package, that package stays cheaper
    const smallestPackage = Math.min(
      ...getHalbtaxPlusPackages(getAgeGroupWithoutDisability(inputs.age, inputs.isUnder25)).map(option => option.cost)
    );
    for (let cost = 0; cost <= Math.min(maxCost, smallestPackage * 2); cost++) {
      if (isBestAt(cost)) {
        return cost;
      }
    }
    return null;
  }

  let low = 0;
  let high = maxCost;
  let bestPoint: number | null = null;
  while (high - low > precision) {
    const mid = Math.floor((low + high) / 2);
    if (isBestAt(mid)) {
      bestPoint = mid;
      high = mid;
    } else {
      low = mid;
    }
  }

  // Step through the last few francs to find the exact point
  const from = Math.max(0, (bestPoint || low) - precision);
  const to = Math.min(maxCost, (bestPoint || high) + precision);
  for (let cost = from; cost <= to; cost++) {
    if (isBestAt(cost)) {
      return cost;
    }
  }
  return bestPoint;
}

/**
 * Break-even points for the user's settings, next to the user's own costs. All of
 * them are travel costs without dog and bike passes: every option pays the same for
 * those, so they do not change which one is best.
 */
export function calculateBreakEvenPoints(inputs: CalculationInputs, results: CalculationResults): BreakEvenPoints {
  const currentCosts = results.yearlySpendingFull;
  const halbtaxBest = findBreakEvenPoint('halbtax', inputs);
  const gaBest = findBreakEvenPoint('ga', inputs);
  const bestType = results.bestOption.type;
  // The points of the best option are whole CHF, so it can win up to a franc below them
  const toPoint = (cost: number, isBest: boolean = false): BreakEvenPoint => {
    // A free Halbtax pays off from the start
    const percent = cost > 0 ? (currentCosts / cost) * 100 : 100;
    return { cost, percentReached: isBest || currentCosts >= cost ? Math.max(100, percent) : Math.min(99, percent) };
  };

  return {
    currentCosts,
    halbtaxVsTickets: isHalbtaxAvailable(inputs.age) ? toPoint(getHalbtaxCost(inputs) * 2) : null,
    halbtaxBest: halbtaxBest === null ? null : toPoint(halbtaxBest, bestType === 'halbtax'),
    gaVsTickets: toPoint(results.gaTotal - getAdditionalPassCosts(inputs)),
    gaBest: gaBest === null ? null : toPoint(gaBest, bestType === 'ga'),
    isGABest: bestType === 'ga'
  };
}
