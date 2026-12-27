import {
  AgeGroup,
  GARefund,
  HalbtaxPlusOption,
  MIN_MONTHS_OF_GA,
  STRECKENABO_MONTHS_PER_ANNUAL_PRICE,
  StreckenaboPrice,
  bikePrices,
  dogPrices,
  getAgeGroupWithoutDisability,
  getGANightPrice,
  getGAPrice,
  getGARefund,
  getHalbtaxPlusOptions,
  getHalbtaxPrice,
  getMonthlyGAPrice,
  getOneMonthGAPrice,
  getStreckenaboPrices,
  isGANightEligible,
  isHalbtaxAvailable,
  lowestRoundTripPrices,
  paysReducedPrice
} from './pricing';

/** Average weeks per month. Twelve months count as 51.96 weeks. */
const WEEKS_PER_MONTH = 4.33;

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
  /** The route starts or ends at Geneva airport, where a Streckenabo is for fewer kilometres than a ticket */
  isGenevaAirport?: boolean;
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

/** All options but the one with Streckenabos */
export type BasicOption =
  | { type: 'none'; total: number }
  | { type: 'halbtax'; total: number }
  | { type: 'halbtaxplus'; total: number; credit: number; details: HalbtaxPlusDetails }
  | { type: 'ganight'; total: number; gaNightDetails: GANightDetails }
  | { type: 'ga'; total: number };

/** A Streckenabo for a route, and what it costs */
export interface StreckenaboPass<R extends Route = Route> {
  route: R;
  annualPrice: number;
  /**
   * The ticket price is in the national tariff, so the prices of the pass are those of this tariff too. Otherwise they are
   * a rough estimate from the two nearest ticket prices. A fare network can have a ticket at the same price by chance, and
   * no Streckenabo within the network. The price does not tell these apart.
   */
  isTariffPrice: boolean;
  /** Price of a monthly pass, or a twelfth of the annual price for a route of a whole year */
  monthlyCost: number;
  /** Price for the duration of the route: monthly passes, or the annual pass when it costs no more */
  price: number;
  /**
   * The same for the shorter of two distances with the same ticket price, for example for 5-6 km when the ticket price is
   * the one for 5-8 km. `price` is the one for the longer distance then.
   */
  shorterDistancePrice?: number;
  isAnnualPass: boolean;
  /** Full price of a round trip over the shortest and the longest distance that the tariff has a pass for */
  validRange: { min: number; max: number };
  isInValidRange: boolean;
}

export interface StreckenaboEstimate<R extends Route = Route> extends StreckenaboPass<R> {
  /** The pass is part of the best option for all travel */
  isWorthwhile: boolean;
  /** The pass costs less than all `alternatives`. It can still not be worthwhile, for example next to a GA for other travel. */
  isBestForRoute: boolean;
  /** The other ways to pay for this route on its own, over its duration. Without dog and bike passes, which all of them need. */
  alternatives: ComparedOptions;
}

/** Streckenabos for some routes, and the cheapest way to pay for all other travel */
export interface StreckenaboOption<R extends Route = Route> {
  type: 'streckenabo';
  total: number;
  /** In the order of the routes */
  passes: StreckenaboPass<R>[];
  /** Its total includes the dog and bike passes, like every total. Never a GA, because it covers the routes of the passes too. */
  rest: Exclude<BasicOption, { type: 'ga' }>;
  /** What the other travel costs: the total of `rest` without the dog and bike passes. 0 when there is no other travel. */
  restCosts: number;
  /** The price of a pass is not in the tariff, so the total is only a rough estimate */
  isEstimate: boolean;
}

export type SubscriptionOption<R extends Route = Route> = BasicOption | StreckenaboOption<R>;

/**
 * The annual GA, paid once a year or every month, or GAs for one month each. 'cancelled' is the annual GA that is paid
 * once and cancelled before the year is over, which gives a part of the price back.
 */
export type GAType = 'annual' | 'monthlyPayment' | 'oneMonth' | 'cancelled';

/** All options but the Streckenabo for some travel, and the best of them */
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
  /** The cheapest GA for the routes and the budget, together with tickets for travel after it */
  gaType: GAType;
  /** Months to pay for. Not set for the type 'annual'. */
  gaMonthsUsed?: number;
  /** The price of each of these months. Only set for the types that are paid by the month. */
  gaPricePerMonth?: number;
  /** Only set for the type 'cancelled' */
  gaRefund?: GARefund;
  /**
   * Tickets for travel after these months: on routes that last longer, and for the budget. 0 with the annual GA. All
   * routes count as starting together with the GA.
   */
  gaTicketCosts: number;
  /** Set only when a Halbtax makes these tickets cheaper. 0 when the Halbtax is free. */
  gaHalbtaxPrice?: number;
  options: BasicOption[];
  bestOption: BasicOption;
}

export interface CalculationResults<R extends Route = Route> extends Omit<ComparedOptions, 'options' | 'bestOption'> {
  /** The one with Streckenabos comes last. It is only there when the tariff has a pass for a route. */
  options: SubscriptionOption<R>[];
  bestOption: SubscriptionOption<R>;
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

/** The routes in `coveredRoutes` need no tickets. They still count for how long a weekly or monthly budget runs. */
function getTravelCosts(inputs: TicketInputs, coveredRoutes: Route[] = []): TravelCosts {
  const { age, inputMode, additionalBudgetIsGANight } = inputs;
  switch (inputMode) {
    case 'direct':
      return { total: ticketCostsOfSum(toAmount(inputs.yearlySpendingDirect), inputs.directIsHalbtaxPrice, age), outsideGANight: null };
    case 'pdf':
      return { total: ticketCostsOfSum(toAmount(inputs.pdfTotal), inputs.pdfIsHalbtaxPrice, age), outsideGANight: null };
    case 'simple': {
      const routes = inputs.routes.filter(route => !coveredRoutes.includes(route));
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
 * Every package uses up the customer's own deposit first and then the bonus, and SBB refunds the rest of the deposit
 * after a year. So the last reload costs as much as the tickets it pays for, up to the price of the package.
 * Source: Alliance SwissPass T658 (edition 13.12.2026, sections 2.6.6, 2.7.2 and 2.8)
 */
function calculateReloads(remainingCosts: number, { credit, cost }: HalbtaxPlusOption) {
  const reloadCount = Math.ceil(remainingCosts / credit);
  const lastReloadUsage = remainingCosts % credit || credit;
  const lastReloadRatio = lastReloadUsage / credit;
  const reloadCost = (reloadCount - 1) * cost + Math.min(lastReloadUsage, cost);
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
  type: GAType;
  total: number;
  monthsUsed?: number;
  pricePerMonth?: number;
  refund?: GARefund;
  ticketCosts: number;
  halbtaxPrice?: number;
}

/** Travel in the same amount every month, from the start of the GA on */
interface TravelPeriod {
  costs: TicketCosts;
  durationMonths: number;
}

/**
 * How long each route and the budget last. The routes have no start date, so all of them count as starting together. A
 * yearly budget is travel spread evenly over the year, and the others run as long as the longest route.
 */
const getTravelPeriods = (inputs: TicketInputs): TravelPeriod[] => [
  ...inputs.routes.map(route => ({ costs: ticketCostsOfRoute(route, inputs.age), durationMonths: toAmount(route.durationMonths) })),
  {
    costs: ticketCostsOfBudget(inputs),
    durationMonths: inputs.additionalBudgetFrequency === 'yearly' ? 12 : longestDuration(inputs.routes)
  }
];

/** The part of the travel that is left after some months */
const getTicketCostsAfter = (months: number, periods: TravelPeriod[]): TicketCosts =>
  addTicketCosts(periods.filter(({ durationMonths }) => durationMonths > months).map(({ costs, durationMonths }) => {
    const toRest = (amount: number): number => amount * (durationMonths - months) / durationMonths;
    return { regular: toRest(costs.regular), reduced: toRest(costs.reduced) };
  }));

/** A GA for some months, and what it costs without any tickets */
interface ShorterGA extends Pick<GACosts, 'type' | 'pricePerMonth' | 'refund'> {
  monthsUsed: number;
  price: number;
}

/** The ways to have a GA for this many months, without a refund and with one. Two of them have a minimum term. */
function getShorterGAs({ age, isUnder25, isFirstClass }: SubscriptionSettings, months: number): { withoutRefund: ShorterGA[]; withRefund: ShorterGA[] } {
  const paidByMonth = (type: GAType, monthsUsed: number, pricePerMonth: number): ShorterGA =>
    ({ type, monthsUsed, pricePerMonth, price: pricePerMonth * monthsUsed });
  const contractMonths = Math.max(months, MIN_MONTHS_OF_GA);
  const refund = getGARefund(age, isFirstClass, contractMonths);
  return {
    withoutRefund: [
      paidByMonth('monthlyPayment', contractMonths, getMonthlyGAPrice(age, isFirstClass)),
      paidByMonth('oneMonth', months, getOneMonthGAPrice(getAgeGroupWithoutDisability(age, isUnder25), isFirstClass))
    ],
    // After a whole year there is nothing to get back
    withRefund: contractMonths < 12 ? [{ type: 'cancelled', monthsUsed: contractMonths, refund, price: refund.paid - refund.payout }] : []
  };
}

/**
 * Compare the annual GA with those for a shorter time: the GA with monthly payment and the annual GA that is cancelled
 * early, which have a minimum term, and one or more GAs for one month. They only apply to routes, because the other input
 * modes have no duration. Travel after the last month of the GA needs tickets, at the usual price or with a Halbtax at half
 * price.
 *
 * A shorter GA ends together with a route, or after its minimum term. No other number of months can cost less than all of
 * these: between them, every further month costs the same and saves the same tickets, so it is best to go on or to stop
 * for good. If more months than the longest route were worth it for a yearly budget, a whole year would be even better,
 * and the annual GA costs less than twelve months of the others. If fewer months than the shortest route were worth it, no
 * GA at all would be, so they do not count: otherwise a GA for one month would be the cheapest GA for every route with
 * little travel.
 */
function calculateGA(inputs: CalculationInputs): GACosts {
  const { age, isFirstClass } = inputs;
  const annual: GACosts = { type: 'annual', total: getGAPrice(age, isFirstClass), ticketCosts: 0 };
  if (inputs.inputMode !== 'simple') {
    return annual;
  }

  // Routes without any travel need no GA, but a weekly or monthly budget runs as long as the longest of all routes
  const usedRoutes = inputs.routes.filter(route => calculateRouteTicketCosts(route, age) > 0);
  const durations = [longestDuration(inputs.routes), ...usedRoutes.map(route => toAmount(route.durationMonths))];
  const shorterGAs = [...new Set(durations)].sort((a, b) => b - a).map(months => getShorterGAs(inputs, months));

  const travelPeriods = getTravelPeriods(inputs);
  const withTickets = (gas: ShorterGA[], priceOf: keyof TicketCosts, halbtaxPrice?: number): GACosts[] =>
    gas.map(({ price, ...ga }) => {
      const ticketCosts = getTicketCostsAfter(ga.monthsUsed, travelPeriods)[priceOf];
      return { ...ga, total: price + (halbtaxPrice ?? 0) + ticketCosts, ticketCosts, halbtaxPrice };
    });
  const withAnyTickets = (gas: ShorterGA[]): GACosts[] => [
    ...withTickets(gas, 'regular'),
    ...(isHalbtaxAvailable(age) ? withTickets(gas, 'reduced', getHalbtaxCost(inputs)) : [])
  ];

  // On a tie the first variant wins, so simpler variants come first, and then the GA that covers more months. The ones with
  // a refund come last, because the whole price is due first.
  return [
    annual,
    ...withAnyTickets(shorterGAs.flatMap(({ withoutRefund }) => withoutRefund)),
    ...withAnyTickets(shorterGAs.flatMap(({ withRefund }) => withRefund))
  ].reduce((best, current) => (isCheaper(current.total, best.total) ? current : best));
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

/** Less than half a Rappen is no difference, but the error of the binary fractions */
const isSamePrice = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;
const isCheaper = (a: number, b: number): boolean => a < b && !isSamePrice(a, b);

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
 * "ohne T650" in 4.2.1). Geneva airport has a price table of its own for that. For Zurich airport the tariff does not say
 * how many kilometres it is, so the pass can cost less there than this price.
 *
 * The Modul-Abo for a route together with zones of a fare network can cost less too (T657, edition 13.12.2026, sections
 * 1.2 and 4.2). Its price depends on the networks at both ends, on their zones and on the station where the route leaves
 * them, and nothing here knows these. That is why the page only mentions it.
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

function getStreckenabo<R extends Route>(route: R, { age, isUnder25, isFirstClass }: SubscriptionSettings): StreckenaboPass<R> {
  const fullCost = getRoundTripPrices(route).full;
  // T650 (edition 13.12.2026, section 2.1.2) has the groups from 6 to 24.99 and from 25 years, and none for disabilities
  const prices = getStreckenaboPrices(getAgeGroupWithoutDisability(age, isUnder25), isFirstClass, route.isGenevaAirport);
  const { annualPass: annualPrice, shorterDistancePass, isTariffPrice } = calculateStreckenabo(fullCost, prices);
  const durationMonths = toAmount(route.durationMonths);
  const isAnnualPass = durationMonths >= STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  // In the tariff this is a whole number of francs
  const toMonthlyPrice = (annualPass: number): number => annualPass / STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
  const toPrice = (annualPass: number): number => isAnnualPass ? annualPass : toMonthlyPrice(annualPass) * durationMonths;
  const price = toPrice(annualPrice);
  // A cheaper ticket is not from this tariff, but for example from a regional fare network, which has passes of its own
  // (T650, sections 1.2 and 2.2.1). A more expensive one is for more than 250 km, where the tariff ends. To and
  // from Geneva airport it ends at a ticket for 260 km, which has the pass for 250 km.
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
 * The options for the travel that is not covered by a GA or a Streckenabo. Other `travelCosts` than those of the inputs
 * answer what would be best for more or less of the same travel, or for the travel that no Streckenabo covers.
 */
function compareOptionsWithoutGA(inputs: CalculationInputs, travelCosts: TravelCosts) {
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

  // On a tie the first option wins, so simpler options come first
  const options: StreckenaboOption['rest'][] = [
    { type: 'none', total: noAboTotal },
    ...(halbtaxTotal !== null ? [{ type: 'halbtax' as const, total: halbtaxTotal }] : []),
    ...halbtaxPlusOptions.map(details => ({
      type: 'halbtaxplus' as const,
      total: details.total,
      credit: details.credit,
      details
    })),
    ...(gaNight ? [{ type: 'ganight' as const, total: gaNight.total, gaNightDetails: gaNight }] : [])
  ];

  return { yearlySpendingFull, halbtaxTicketCosts, noAboTotal, halbtaxTotal, halbtaxPlusOptions, options };
}

/** Compare all options but the Streckenabo */
function compareOptions(
  inputs: CalculationInputs,
  travelCosts: TravelCosts = getTravelCosts(inputs),
  ga: GACosts = calculateGA(inputs)
): ComparedOptions {
  const withoutGA = compareOptionsWithoutGA(inputs, travelCosts);
  const gaTotal = ga.total + getAdditionalPassCosts(inputs);
  const options: BasicOption[] = [...withoutGA.options, { type: 'ga', total: gaTotal }];

  return {
    ...withoutGA,
    gaTotal,
    gaType: ga.type,
    gaMonthsUsed: ga.monthsUsed,
    gaPricePerMonth: ga.pricePerMonth,
    gaRefund: ga.refund,
    gaTicketCosts: ga.ticketCosts,
    gaHalbtaxPrice: ga.halbtaxPrice,
    options,
    bestOption: cheapest(options)
  };
}

/** Some routes with a Streckenabo, and the travel that is left for tickets */
interface StreckenaboCombination<R extends Route> {
  passes: StreckenaboPass<R>[];
  price: number;
  otherTravel: TravelCosts;
}

/** Every further route doubles the number of combinations, so ten of them have 1023 */
const MAX_COMBINED_ROUTES = 10;

/**
 * All combinations of Streckenabos for the routes that the tariff has a pass for, starting with single passes. With more
 * than ten such routes, only those count where a pass saves the most compared to tickets without a subscription.
 */
function getStreckenaboCombinations<R extends Route>(inputs: CalculationInputs<R>, passes: StreckenaboPass<R>[]): StreckenaboCombination<R>[] {
  const getSavings = ({ route, price }: StreckenaboPass<R>): number => calculateRouteTicketCosts(route, inputs.age) - price;
  const available = passes.filter(pass => pass.isInValidRange);
  const mostUseful = available.length > MAX_COMBINED_ROUTES
    ? new Set([...available].sort((a, b) => getSavings(b) - getSavings(a)).slice(0, MAX_COMBINED_ROUTES))
    : new Set(available);
  return available
    .filter(pass => mostUseful.has(pass))
    .reduce<StreckenaboPass<R>[][]>((subsets, pass) => [...subsets, ...subsets.map(subset => [...subset, pass])], [[]])
    .slice(1) // The empty one
    .sort((a, b) => a.length - b.length)
    .map(subset => ({
      passes: subset,
      price: subset.reduce((sum, pass) => sum + pass.price, 0),
      otherTravel: getTravelCosts(inputs, subset.map(pass => pass.route))
    }));
}

/**
 * The cheapest combination with a total below `limit`. The credit of Halbtax Plus does not pay for a Streckenabo (T658,
 * section 2.6.10), and the tariff has no lower price for it with a Halbtax (T650, section 2.1.2, both editions
 * 13.12.2026), so the passes and the other travel do not change the price of each other.
 */
function findCheapestCombination<R extends Route>(
  inputs: CalculationInputs<R>,
  combinations: StreckenaboCombination<R>[],
  limit: number = Infinity,
  toOtherTravel: (travelCosts: TravelCosts) => TravelCosts = travelCosts => travelCosts
): StreckenaboOption<R> | null {
  let best: StreckenaboOption<R> | null = null;
  for (const { passes, price, otherTravel } of combinations) {
    // On a tie the first combination wins, and those with fewer passes come first
    const lowestTotal: number = best?.total ?? limit;
    if (!isCheaper(price, lowestTotal)) {
      continue; // The other travel cannot make it cheaper
    }
    const rest = cheapest(compareOptionsWithoutGA(inputs, toOtherTravel(otherTravel)).options);
    const total = price + rest.total;
    if (isCheaper(total, lowestTotal)) {
      best = {
        type: 'streckenabo',
        total,
        passes,
        rest,
        restCosts: rest.total - getAdditionalPassCosts(inputs),
        isEstimate: passes.some(pass => !pass.isTariffPrice)
      };
    }
  }
  return best;
}

/** The Streckenabos that the routes could have. The other input modes have no routes. */
const getStreckenabos = <R extends Route>(inputs: CalculationInputs<R>): StreckenaboPass<R>[] =>
  inputs.inputMode === 'simple' ? inputs.routes.map(route => getStreckenabo(route, inputs)) : [];

/**
 * Main calculation function
 */
export function calculateFareOptions<R extends Route>(inputs: CalculationInputs<R>): CalculationResults<R> {
  const compared = compareOptions(inputs);
  const passes = getStreckenabos(inputs);
  const withPasses = findCheapestCombination(inputs, getStreckenaboCombinations(inputs, passes));
  // On a tie the simpler option wins, which is the one without a pass
  const isPassBest = withPasses !== null && isCheaper(withPasses.total, compared.bestOption.total);
  return {
    ...compared,
    options: withPasses ? [...compared.options, withPasses] : compared.options,
    bestOption: isPassBest ? withPasses : compared.bestOption,
    streckenabos: passes.map(pass => {
      const alternatives = compareOptionsForRoute(pass.route, inputs);
      return {
        ...pass,
        isWorthwhile: isPassBest && withPasses.passes.includes(pass),
        isBestForRoute: pass.isInValidRange && isCheaper(pass.price, alternatives.bestOption.total),
        alternatives
      };
    })
  };
}

/**
 * Savings of the best option over no subscription, in percent. Without any costs there is nothing to save.
 */
export function calculateSavingsPercent({ noAboTotal, bestOption }: { noAboTotal: number; bestOption: { total: number } }): number {
  return noAboTotal > 0 ? (1 - bestOption.total / noAboTotal) * 100 : 0;
}

/**
 * Find the lowest annual travel cost, in whole CHF, at which a subscription is
 * the best option. Runs the main calculation for more or less of the user's own
 * travel, with the same GA and the same shares of GA Night travel and of the reduced price. The GA keeps its
 * months and the tickets for travel after them, so only travel during these months changes. A Streckenabo keeps
 * its price, because these are more or fewer trips on the same routes. The range includes the user's costs, so a
 * subscription that is best for them has a point.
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
  const currentCosts = getTravelCosts(inputs);
  const currentTotal = currentCosts.total.regular;
  const ga = calculateGA(inputs);
  // Without any travel there are no shares to keep, and no route that needs a pass
  const combinations = currentTotal > 0 ? getStreckenaboCombinations(inputs, getStreckenabos(inputs)) : [];
  const isBestAt = (annualTravelCost: number): boolean => {
    const toScale = ({ regular, reduced }: TicketCosts): TicketCosts =>
      ({ regular: annualTravelCost * (regular / currentTotal), reduced: annualTravelCost * (reduced / currentTotal) });
    const toScaledTravel = ({ total, outsideGANight }: TravelCosts): TravelCosts =>
      ({ total: toScale(total), outsideGANight: outsideGANight && toScale(outsideGANight) });
    const travelCosts = currentTotal > 0
      ? toScaledTravel(currentCosts)
      : { total: ticketCostsOfSum(annualTravelCost, paysReducedPrice(inputs.age), inputs.age), outsideGANight: null };
    const { bestOption } = compareOptions(inputs, travelCosts, ga);
    return bestOption.type === targetType && findCheapestCombination(inputs, combinations, bestOption.total, toScaledTravel) === null;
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
