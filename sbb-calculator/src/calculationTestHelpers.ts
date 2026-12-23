import { CalculationInputs, Route } from './calculationUtils';

type InputOverrides = Partial<Omit<CalculationInputs, 'routes'>> & { routes?: Partial<Route>[] };

/** A route the way the app creates it: weekly trips all year round. */
export const makeRoute = (overrides: Partial<Route> = {}): Route => ({
  id: 1,
  trips: 1,
  cost: 20,
  isHalbtaxPrice: false,
  durationMonths: 12,
  frequencyType: 'weekly',
  isGANightEligible: false,
  ...overrides
});

/** The app's default settings (adult, 2nd class, new customer) without any travel. */
export const makeInputs = ({ routes = [], ...overrides }: InputOverrides = {}): CalculationInputs => ({
  age: 'erwachsene',
  isUnder25: false,
  isFirstClass: false,
  isNewCustomer: true,
  getFreeHalbtax: false,
  hasHundePass: false,
  hasVeloPass: false,
  allowHalbtaxPlusReload: true,
  inputMode: 'simple',
  routes: routes.map(makeRoute),
  additionalBudget: 0,
  additionalBudgetFrequency: 'yearly',
  additionalBudgetIsHalbtax: false,
  additionalBudgetIsGANight: false,
  yearlySpendingDirect: 0,
  directIsHalbtaxPrice: false,
  pdfTotal: null,
  pdfIsHalbtaxPrice: false,
  ...overrides
});
