import {
  AgeGroup,
  HalbtaxPlusOption,
  STRECKENABO_MONTHS_PER_ANNUAL_PRICE,
  StreckenaboPrice,
  bikePrices,
  dogPrices,
  getAgeGroupWithoutDisability,
  getGANightPrice,
  getGAPrice,
  getHalbtaxPlusOptions,
  getHalbtaxPrice,
  getMonthlyGAPrice,
  getStreckenaboPrices,
  isGANightEligible,
  isHalbtaxAvailable,
  lowestRoundTripPrices,
  paysReducedPrice
} from './pricing';

/** Average weeks per month. Twelve months count as 51.96 weeks. */
const WEEKS_PER_MONTH = 4.33;

/** The monthly GA has a minimum contract of six months. */
const MIN_GA_MONTHS = 6;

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
  /**
   * The ticket price is in the tariff, so the prices of the pass are those of the tariff too. Otherwise they are a rough
   * estimate from the two nearest ticket prices.
   */
  isTariffPrice: boolean;
  /** Price of a monthly pass, or a twelfth of the annual price for a route of a whole year */
  monthlyCost: number;
  /** Price for the duration of the route: monthly passes, or the annual pass when it costs no more */
  price: number;
  /** The same for 5-6 km, when the ticket price is the one for 5-8 km. `price` is the one for 7-8 km then. */
  shorterDistancePrice?: number;
  isAnnualPass: boolean;
  /** It costs less than every option in `alternatives` */
  isWorthwhile: boolean;
  /** The other ways to pay for this route on its own, over its duration. Without dog and bike passes, which all of them need. */
  alternatives: ComparedOptions;
  /** Full price of a round trip over the shortest and the longest distance that the tariff has a pass for */
  validRange: { min: number; max: number };
  isInValidRange: boolean;
}

/** All options for some travel, and the best of them */
export interface ComparedOptions {
  /** Tickets without a subscription: at full price, for children at the reduced price */
  yearlySpendingFull: number;
  /** The same tickets at the reduced price. Children pay it without a Halbtax. */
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
  /** Set only when a Halbtax makes these tickets cheaper. 0 when the Halbtax is free. */
  gaHalbtaxPrice?: number;
  options: SubscriptionOption[];
  bestOption: SubscriptionOption;
}

export interface CalculationResults<R extends Route = Route> extends ComparedOptions {
  streckenabos: StreckenaboEstimate<R>[];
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
  /**
   * From here a subscription costs less than tickets without one. Null for children, who cannot buy a Halbtax, and for
   * tickets that it does not make cheaper.
   */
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

/** Cost of a route over its duration, at this price for a round trip */
const costOfTrips = (route: Route, roundTripPrice: number): number => {
  const trips = toAmount(route.trips);
  const durationMonths = toAmount(route.durationMonths);
  return route.frequencyType === 'weekly'
    ? trips * roundTripPrice * (durationMonths * WEEKS_PER_MONTH)
    : trips * roundTripPrice * durationMonths;
};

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

/**
 * Full and reduced price of a round trip. The price the user entered never changes, and the other one follows from it:
 * - The reduced price is half of the full one, at least the lowest price of the tariff, but never more than the full one.
 * - The lowest reduced price belongs to the lowest full price, which is less than twice as much.
 */
export function getRoundTripPrices({ cost, isHalbtaxPrice }: Pick<Route, 'cost' | 'isHalbtaxPrice'>): { full: number; reduced: number } {
  const price = toAmount(cost);
  const lowest = lowestRoundTripPrices;
  return isHalbtaxPrice
    ? { full: price <= lowest.reduced ? Math.min(price * 2, lowest.full) : price * 2, reduced: price }
    : { full: price, reduced: Math.min(price, Math.max(price / 2, lowest.reduced)) };
}

/**
 * Calculate ticket costs with Halbtax discount from the costs at full price. Only for the sum of many tickets: the
 * lowest price of a reduced ticket cannot count here, because the price of each ticket is unknown.
 */
export function calculateHalbtaxTicketCosts(fullPrice: number): number {
  return fullPrice / 2;
}

/** What the same tickets cost with and without a reduction */
interface TicketCosts {
  /** Without a subscription: the full price, for children the reduced one */
  regular: number;
  /** With a Halbtax. It does not reduce the price for children any further (T654, edition 13.12.2026, section 5.1.1.2). */
  reduced: number;
}

const toTicketCosts = (full: number, reduced: number, age: AgeGroup): TicketCosts =>
  ({ regular: paysReducedPrice(age) ? reduced : full, reduced });

const ticketCostsOfRoute = (route: Route, age: AgeGroup): TicketCosts => {
  const { full, reduced } = getRoundTripPrices(route);
  return toTicketCosts(costOfTrips(route, full), costOfTrips(route, reduced), age);
};

/** What the tickets of a route cost without a subscription, over its duration */
export const calculateRouteTicketCosts = (route: Route, age: AgeGroup): number =>
  ticketCostsOfRoute(route, age).regular;

/** For an amount that is the sum of many tickets */
const ticketCostsOfSum = (amount: number, isHalbtaxPrice: boolean, age: AgeGroup): TicketCosts =>
  isHalbtaxPrice
    ? toTicketCosts(amount * 2, amount, age)
    : toTicketCosts(amount, calculateHalbtaxTicketCosts(amount), age);

const ticketCostsOfBudget = (inputs: TicketInputs): TicketCosts =>
  ticketCostsOfSum(calculateAdditionalBudgetCost(inputs), inputs.additionalBudgetIsHalbtax, inputs.age);

const addTicketCosts = (costs: TicketCosts[]): TicketCosts =>
  costs.reduce((sum, { regular, reduced }) => ({ regular: sum.regular + regular, reduced: sum.reduced + reduced }), { regular: 0, reduced: 0 });

/** Travel costs without a subscription, and the same travel at the reduced price */
interface TravelCosts {
  total: TicketCosts;
  /** The part that a GA Night does not cover. Null when no travel is marked as covered by it. */
  outsideGANight: TicketCosts | null;
}

function getTravelCosts(inputs: TicketInputs): TravelCosts {
  const { age, inputMode, routes, additionalBudgetIsGANight } = inputs;
  switch (inputMode) {
    case 'direct':
      return { total: ticketCostsOfSum(toAmount(inputs.yearlySpendingDirect), inputs.directIsHalbtaxPrice, age), outsideGANight: null };
    case 'pdf':
      return { total: ticketCostsOfSum(toAmount(inputs.pdfTotal), inputs.pdfIsHalbtaxPrice, age), outsideGANight: null };
    case 'simple': {
      const costsOf = (someRoutes: Route[]) => someRoutes.map(route => ticketCostsOfRoute(route, age));
      const budgetCosts = ticketCostsOfBudget(inputs);
      const isGANightUsed = routes.some(route => route.isGANightEligible) || (budgetCosts.regular > 0 && additionalBudgetIsGANight);
      return {
        total: addTicketCosts([...costsOf(routes), budgetCosts]),
        outsideGANight: isGANightUsed
          ? addTicketCosts([
              ...costsOf(routes.filter(route => !route.isGANightEligible)),
              ...(additionalBudgetIsGANight ? [] : [budgetCosts])
            ])
          : null
      };
    }
  }
}

/**
 * Calculate travel costs without any subscription, for the entered duration
 */
export function calculateYearlySpending(inputs: TicketInputs): number {
  return getTravelCosts(inputs).total.regular;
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
 * the months it does not cover, at the usual price or with a Halbtax at half price.
 * The routes need no tickets next to it, because it is valid for as long as they last.
 */
function calculateGA(inputs: CalculationInputs, halbtaxPrice: number): GACosts {
  const annual: GACosts = { total: getGAPrice(inputs.age, inputs.isFirstClass), ticketCosts: 0 };
  if (inputs.inputMode !== 'simple') {
    return annual;
  }

  const monthsUsed = Math.max(longestDuration(inputs.routes), MIN_GA_MONTHS);
  const monthlyPrice = getMonthlyGAPrice(inputs.age, inputs.isFirstClass) * monthsUsed;
  const budgetCosts = ticketCostsOfBudget(inputs);
  const toUncoveredPart = (yearlyCosts: number): number =>
    inputs.additionalBudgetFrequency === 'yearly' ? yearlyCosts * (12 - monthsUsed) / 12 : 0;
  const ticketCosts = toUncoveredPart(budgetCosts.regular);
  const halbtaxTicketCosts = toUncoveredPart(budgetCosts.reduced);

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
  travelOutside: TicketCosts | null,
  halbtaxPrice: number,
  additionalPassCosts: number
): GANightDetails | null {
  // It is for everyone from 6 to 24.99 years, also with disabilities (T654, edition 13.12.2026, section 6.1.1)
  const ageGroup = getAgeGroupWithoutDisability(age, isUnder25);
  if (travelOutside === null || !isGANightEligible(ageGroup, isFirstClass)) {
    return null;
  }

  const { regular: ticketCosts, reduced: halbtaxCosts } = travelOutside;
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

/** Prices in the tariff are multiples of CHF 0.10. The rest is the error of the binary fractions. */
const isSamePrice = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

/** An annual Streckenabo for a ticket price */
type StreckenaboMatch = Pick<StreckenaboPrice, 'annualPass' | 'shorterDistancePass'> & { isTariffPrice: boolean };

/**
 * Find the price of an annual Streckenabo from the full price of a round trip, with a price table of the tariff.
 * The rules are the same for both classes and all ages:
 * - A ticket price in the table belongs to one distance, so the pass has the price of the tariff for this distance.
 * - A ticket price between two rows gives a pass price between theirs, in proportion. This is only an estimate: the
 *   tariff has no such tickets, but regional fare networks and companies with fares of their own do, and saver tickets.
 * - A ticket price below or above the table gives the pass for the shortest or the longest distance.
 *
 * Passes and tickets go by the same distance (T603, edition 13.12.2026, sections 0.2 and 4.2.1), with one exception: on
 * the lines to the airports of Geneva and Zurich, tickets count more kilometres than passes (sections 2.3.1 and 4.1, and
 * "ohne T650" in 4.2.1). The pass can cost less there than this price.
 */
export function calculateStreckenabo(roundTripPrice: number, prices: StreckenaboPrice[]): StreckenaboMatch {
  const match = prices.find(price => isSamePrice(price.roundTrip, roundTripPrice));
  if (match) {
    const { annualPass, shorterDistancePass } = match;
    return { annualPass, shorterDistancePass, isTariffPrice: true };
  }
  const next = prices.findIndex(price => price.roundTrip > roundTripPrice);
  if (next === 0) {
    return { annualPass: prices[0].annualPass, isTariffPrice: false };
  }
  if (next === -1) {
    return { annualPass: prices[prices.length - 1].annualPass, isTariffPrice: false };
  }
  const [from, to] = [prices[next - 1], prices[next]];
  const share = (roundTripPrice - from.roundTrip) / (to.roundTrip - from.roundTrip);
  return { annualPass: from.annualPass + share * (to.annualPass - from.annualPass), isTariffPrice: false };
}

/**
 * The options for one route on its own. The pass is only valid there, so it has to compete with what the others cost for
 * the same travel, and not with what they cost for all routes and the budget.
 */
const compareOptionsForRoute = (route: Route, inputs: CalculationInputs): ComparedOptions =>
  compareOptions({ ...inputs, inputMode: 'simple', routes: [route], additionalBudget: 0, hasHundePass: false, hasVeloPass: false });

function estimateStreckenabo<R extends Route>(route: R, inputs: CalculationInputs): StreckenaboEstimate<R> {
  const { age, isUnder25, isFirstClass } = inputs;
  const fullCost = getRoundTripPrices(route).full;
  // T650 (edition 13.12.2026, section 2.1.2) has the groups from 6 to 24.99 and from 25 years, and none for disabilities
  const prices = getStreckenaboPrices(getAgeGroupWithoutDisability(age, isUnder25), isFirstClass);
  const { annualPass: annualPrice, shorterDistancePass, isTariffPrice } = calculateStreckenabo(fullCost, prices);
  const durationMonths = toAmount(route.durationMonths);
  const isAnnualPass = durationMonths >= STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  // In the tariff this is a whole number of francs
  const toMonthlyPrice = (annualPass: number): number => annualPass / STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  const toPrice = (annualPass: number): number => isAnnualPass ? annualPass : toMonthlyPrice(annualPass) * durationMonths;
  const price = toPrice(annualPrice);
  const alternatives = compareOptionsForRoute(route, inputs);
  // A cheaper ticket is not from this tariff, but for example from a regional fare network, which has passes of its own
  // (T650, sections 1.2 and 2.2.1). A more expensive one is for more than 250 km, where the tariff ends.
  const validRange = { min: prices[0].roundTrip, max: prices[prices.length - 1].roundTrip };
  const isInValidRange = isTariffPrice || (fullCost > validRange.min && fullCost < validRange.max);
  return {
    route,
    annualPrice,
    isTariffPrice,
    monthlyCost: durationMonths >= 12 ? annualPrice / 12 : toMonthlyPrice(annualPrice),
    price,
    shorterDistancePrice: shorterDistancePass === undefined ? undefined : toPrice(shorterDistancePass),
    isAnnualPass,
    // Tickets are not the only alternative: for long distances even a GA can cost less (T650, section 4.2.2)
    isWorthwhile: isInValidRange && price < alternatives.bestOption.total,
    alternatives,
    validRange,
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
 * Compare all options but the Streckenabo. Other `travelCosts` than those of the inputs
 * answer what would be best for more or less of the same travel.
 */
function compareOptions(inputs: CalculationInputs, travelCosts: TravelCosts = getTravelCosts(inputs)): ComparedOptions {
  const { age, allowHalbtaxPlusReload } = inputs;

  const { regular: yearlySpendingFull, reduced: halbtaxTicketCosts } = travelCosts.total;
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
    options,
    bestOption: cheapest(options)
  };
}

/**
 * Main calculation function
 */
export function calculateFareOptions<R extends Route>(inputs: CalculationInputs<R>): CalculationResults<R> {
  return {
    ...compareOptions(inputs),
    streckenabos: inputs.inputMode === 'simple' ? inputs.routes.map(route => estimateStreckenabo(route, inputs)) : []
  };
}

/**
 * Savings of the best option over no subscription, in percent. Without any costs there is nothing to save.
 */
export function calculateSavingsPercent({ noAboTotal, bestOption }: ComparedOptions): number {
  return noAboTotal > 0 ? (1 - bestOption.total / noAboTotal) * 100 : 0;
}

/**
 * Find the lowest annual travel cost, in whole CHF, at which a subscription is
 * the best option. Runs the main calculation for more or less of the user's own
 * travel, with the same GA and the same shares of GA Night travel and of the reduced price. The GA keeps its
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
  const isBestAt = (annualTravelCost: number): boolean => {
    const toScale = ({ regular, reduced }: TicketCosts): TicketCosts =>
      ({ regular: annualTravelCost * (regular / total.regular), reduced: annualTravelCost * (reduced / total.regular) });
    // Without any travel there are no shares to keep
    const travelCosts = total.regular > 0
      ? { total: toScale(total), outsideGANight: outsideGANight && toScale(outsideGANight) }
      : { total: ticketCostsOfSum(annualTravelCost, paysReducedPrice(inputs.age), inputs.age), outsideGANight: null };
    return compareOptions(inputs, travelCosts).bestOption.type === targetType;
  };

  if (targetType === 'halbtax') {
    // Once its tickets cost more than the smallest Halbtax Plus package, that package stays cheaper. They cost at least
    // half of the travel costs, so this is the case at twice the price of the package at the latest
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
  // Half, or less where the lowest price of a reduced ticket counts
  const halbtaxSavings = currentCosts > 0 ? 1 - results.halbtaxTicketCosts / currentCosts : 0.5;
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
    halbtaxVsTickets: isHalbtaxAvailable(inputs.age) && halbtaxSavings > 0 ? toPoint(getHalbtaxCost(inputs) / halbtaxSavings) : null,
    halbtaxBest: halbtaxBest === null ? null : toPoint(halbtaxBest, bestType === 'halbtax'),
    gaVsTickets: toPoint(results.gaTotal - getAdditionalPassCosts(inputs)),
    gaBest: gaBest === null ? null : toPoint(gaBest, bestType === 'ga'),
    isGABest: bestType === 'ga'
  };
}
