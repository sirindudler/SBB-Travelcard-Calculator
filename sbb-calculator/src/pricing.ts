// Swiss Federal Railways (SBB) Pricing Structure
// Valid from 13 December 2026
// Sources: Alliance SwissPass T654 (edition 13.12.2026, section 13) and
// https://www.allianceswisspass.ch/de/tarife-vorschriften/tarifmassnahmen
// All prices in Swiss Francs (CHF)

export type AgeGroup = 
  | 'kind'           // 6-16 years
  | 'jugend'         // 16-25 years  
  | 'fuenfundzwanzig' // exactly 25 years old
  | 'erwachsene'     // 26-64/65 years
  | 'senior'         // 64+/65+ years
  | 'behinderung';   // travelers with disabilities

// Nobody under 16 can buy a Halbtax: it starts at 16 years for young people and at 25 for adults.
// Source: Alliance SwissPass T654 (edition 13.12.2026, sections 5.2 and 5.3.2.1)
export type HalbtaxAgeGroup = Exclude<AgeGroup, 'kind'>;

export interface HalbtaxPlusOption {
  cost: number;
  credit: number;
}

export interface GAPrice {
  secondClass: number;
  firstClass: number;
}

export interface HalbtaxPrice {
  newCustomer: number;    // Neukauf
  loyaltyPrice: number;   // Treuepreis (from 2nd year)
}

export interface PriceStructure {
  halbtax: Record<HalbtaxAgeGroup, HalbtaxPrice>;
  ga: Record<AgeGroup, GAPrice>;
  halbtaxPlus: Record<'jugend' | 'erwachsene', Record<string, HalbtaxPlusOption>>;
  ganight: number; // CHF 99 for under 25, 2nd class only
}

// Current SBB pricing, valid from 13 December 2026
export const sbbPricing: PriceStructure = {
  // Half-fare card (Halbtax) annual subscription prices
  halbtax: {
    jugend: { 
      newCustomer: 120, 
      loyaltyPrice: 100 
    },         // Youth (16-25 years)
    fuenfundzwanzig: { 
      newCustomer: 195, 
      loyaltyPrice: 175 
    }, // 25-year-olds use adult pricing
    erwachsene: {
      newCustomer: 195,
      loyaltyPrice: 175
    },   // Adult (25+ years)
    senior: { 
      newCustomer: 195, 
      loyaltyPrice: 175 
    },       // Seniors use adult pricing
    behinderung: { 
      newCustomer: 195, 
      loyaltyPrice: 175 
    }   // Disabled travelers use adult pricing
  },

  // General Abonnement (GA) annual subscription prices  
  ga: {
    kind: { 
      secondClass: 1780, 
      firstClass: 2955 
    },           // GA Kind (6-16 years)
    jugend: { 
      secondClass: 2875, 
      firstClass: 4610 
    },         // GA Jugend (16-25 years)
    fuenfundzwanzig: { 
      secondClass: 3535, 
      firstClass: 5730 
    }, // GA 25-Jährige
    erwachsene: { 
      secondClass: 4095, 
      firstClass: 6770 
    },   // GA Erwachsene (26-64/65 years)
    senior: { 
      secondClass: 3260, 
      firstClass: 5260 
    },       // GA Senior/Seniorin (64+/65+ years)
    behinderung: { 
      secondClass: 2725, 
      firstClass: 4320 
    }   // GA für Reisende mit Behinderung
  },

  // Half-fare Plus with travel credit options (only available for youth and adults)
  halbtaxPlus: {
    jugend: {
      '1000': { cost: 600, credit: 1000 },   // CHF 600 for CHF 1000 credit (CHF 400 bonus)
      '2000': { cost: 1125, credit: 2000 },  // CHF 1125 for CHF 2000 credit (CHF 875 bonus)
      '3000': { cost: 1575, credit: 3000 }   // CHF 1575 for CHF 3000 credit (CHF 1425 bonus)
    },
    erwachsene: {
      '1000': { cost: 800, credit: 1000 },   // CHF 800 for CHF 1000 credit (CHF 200 bonus)
      '2000': { cost: 1500, credit: 2000 },  // CHF 1500 for CHF 2000 credit (CHF 500 bonus)
      '3000': { cost: 2100, credit: 3000 }   // CHF 2100 for CHF 3000 credit (CHF 900 bonus)
    }
  },

  // GA Night - only for under 25, 2nd class, night hours (19:00-05:00, weekends until 07:00)
  ganight: 99
};

// Utility function to get pricing data (future-proofing for dynamic pricing)
export const getPricing = (): PriceStructure => {
  return sbbPricing;
};

// Travellers with disabilities only have a price of their own for the GA, which is the same at every age (T654, edition
// 13.12.2026, sections 4.2.6 and 13.2.1). Everything else goes by age alone, so under 25 they pay what young people pay.
export const getAgeGroupWithoutDisability = (ageGroup: AgeGroup, isUnder25: boolean): AgeGroup =>
  ageGroup === 'behinderung' && isUnder25 ? 'jugend' : ageGroup;

// Helper functions for specific price lookups
export const isHalbtaxAvailable = (ageGroup: AgeGroup): ageGroup is HalbtaxAgeGroup => ageGroup !== 'kind';

export const getHalbtaxPrice = (ageGroup: HalbtaxAgeGroup, isNewCustomer: boolean = true): number => {
  return isNewCustomer 
    ? sbbPricing.halbtax[ageGroup].newCustomer
    : sbbPricing.halbtax[ageGroup].loyaltyPrice;
};

// Children from 6 to 15.99 years pay the reduced price without a subscription, as much as others pay with a Halbtax.
// Sources: Alliance SwissPass T600 (edition 13.12.2026, section 2.3.1),
// https://www.allianceswisspass.ch/de/asp/Downloads?download=2666, and T601 (same edition, section 2.4.1)
export const paysReducedPrice = (ageGroup: AgeGroup): boolean => ageGroup === 'kind';

// The reduced price is half of the full one, but a return ticket costs at least CHF 3.40, so for the shortest distance it
// is more than half of CHF 6.60. These are the prices for 2nd class. 1st class needs no limit of its own: its lowest
// prices are CHF 11.20 and exactly half of it, and where a route has no 1st class the price for 2nd class counts.
// Source: T601 (edition 13.12.2026), sections 2.4.2, 2.6.1 and 10.2.1
export const lowestRoundTripPrices = { full: 6.6, reduced: 3.4 };

// A single ticket costs at least CHF 2.40 at the reduced price, for full prices of CHF 3.30, 4.00 and 4.80. Their round
// trips cost CHF 3.40, 4.00 and 4.80 at the reduced price, so nothing tells which one belongs to a single for CHF 2.40.
// Above it, a round trip costs exactly twice as much as a single.
// Source: T601 (edition 13.12.2026), sections 10.2.1 and 11
export const LOWEST_REDUCED_SINGLE_PRICE = 2.4;

export const getGAPrice = (ageGroup: AgeGroup, firstClass: boolean = false): number => {
  return firstClass 
    ? sbbPricing.ga[ageGroup].firstClass
    : sbbPricing.ga[ageGroup].secondClass;
};

export const getMonthlyGAPrice = (ageGroup: AgeGroup, firstClass: boolean = false): number => {
  return firstClass 
    ? monthlyPricing.ga[ageGroup].firstClass
    : monthlyPricing.ga[ageGroup].secondClass;
};

/** Price of one GA-Monatskarte. It has no price for disabilities, so pass the age group from `getAgeGroupWithoutDisability`. */
export const getOneMonthGAPrice = (ageGroup: AgeGroup, firstClass: boolean = false): number => {
  const prices = ageGroup === 'kind' || ageGroup === 'jugend' ? oneMonthGAPrices.under25 : oneMonthGAPrices.from25;
  return firstClass ? prices.firstClass : prices.secondClass;
};

export const getHalbtaxPlusOptions = (ageGroup: 'jugend' | 'erwachsene'): Record<string, HalbtaxPlusOption> => {
  return sbbPricing.halbtaxPlus[ageGroup];
};

export const getHalbtaxPlusBonus = (ageGroup: 'jugend' | 'erwachsene', creditAmount: string): number => {
  const option = sbbPricing.halbtaxPlus[ageGroup][creditAmount];
  return option ? option.credit - option.cost : 0;
};

// GA Night helper functions
export const getGANightPrice = (): number => {
  return sbbPricing.ganight;
};

export const isGANightEligible = (ageGroup: AgeGroup, isFirstClass: boolean): boolean => {
  // GA Night is only available for under 25 (kind, jugend) and 2nd class only
  return (ageGroup === 'kind' || ageGroup === 'jugend') && !isFirstClass;
};

// Age group validation helpers
export const getAgeGroupFromAge = (age: number): AgeGroup => {
  if (age < 6) throw new Error('Children under 6 travel free');
  if (age < 16) return 'kind';
  if (age < 25) return 'jugend';
  if (age === 25) return 'fuenfundzwanzig';
  if (age < 64) return 'erwachsene'; // For women, senior starts at 64
  if (age < 65) return 'erwachsene'; // For men, senior starts at 65
  return 'senior';
};

// Dog and bike passes, same price for all ages
export const dogPrices = { dayPass: 27, monthlyPass: 65, annualPass: 370 };
export const bikePrices = { dayPass: 16, annualPass: 280 };

// Junior-Karte per child and year. With it, children from 6 to 15.99 years travel free with a parent who has a valid ticket.
// Source: Alliance SwissPass T600.3 (edition 13.12.2026, sections 2.1.11, 2.1.12 and 4.1)
export const JUNIOR_CARD_PRICE = 30;

// An annual Streckenabo costs as much as nine monthly ones. The tariff has no other durations.
// Source: Alliance SwissPass T650 (edition 13.12.2026, section 4.1.7),
// https://www.allianceswisspass.ch/de/index.php?section=downloads&download=2671
export const STRECKENABO_MONTHS_PER_ANNUAL_PRICE = 9;

// Prices in CHF of a round trip at full price and of an annual Streckenabo, by distance. A monthly pass costs a ninth.
// The pass "Jugend" is for everyone from 6 to 24.99 years and only sold for 2nd class: in 1st class young people need
// the pass for adults (T650, section 2.1.2). It has prices of its own: 72.5% of the monthly price for adults, rounded up
// to whole francs. 72.5% of the annual price would be up to CHF 9 too low.
// Sources: Alliance SwissPass T601 (edition 13.12.2026, section 11),
// https://www.allianceswisspass.ch/de/asp/Downloads?download=16350, and T650 (same edition as above, section 4.2.1)
type StreckenaboTariffRow = [
  km: string, roundTripSecond: number, roundTripFirst: number, passSecond: number, passYouth: number, passFirst: number
];
const streckenaboTariff: StreckenaboTariffRow[] = [
  ['1-4', 6.6, 11.2, 639, 468, 1062],
  ['5-6', 8, 13.6, 765, 558, 1269],
  ['7-8', 8, 13.6, 900, 657, 1485],
  ['9-10', 9.6, 16.4, 1026, 747, 1701],
  ['11-12', 11.6, 20, 1152, 837, 1908],
  ['13-14', 13.2, 22.8, 1278, 927, 2115],
  ['15-16', 14.8, 25.2, 1404, 1026, 2322],
  ['17-18', 16.4, 28, 1521, 1107, 2511],
  ['19-20', 18, 30.8, 1638, 1188, 2709],
  ['21-22', 19.6, 33.6, 1710, 1242, 2826],
  ['23-24', 21.2, 36.4, 1782, 1296, 2943],
  ['25-26', 23.2, 39.6, 1854, 1350, 3060],
  ['27-28', 24.8, 42.4, 1926, 1404, 3186],
  ['29-30', 26.4, 45.2, 1998, 1449, 3303],
  ['31-33', 28.8, 49.2, 2106, 1530, 3483],
  ['34-36', 31.2, 53.2, 2214, 1611, 3654],
  ['37-39', 33.6, 57.2, 2322, 1692, 3834],
  ['40-42', 36, 61.2, 2385, 1737, 3942],
  ['43-45', 38.4, 65.6, 2448, 1782, 4041],
  ['46-48', 40.8, 69.6, 2511, 1827, 4149],
  ['49-51', 42.4, 72.4, 2574, 1872, 4248],
  ['52-54', 44.4, 75.6, 2637, 1917, 4356],
  ['55-57', 46, 78.4, 2691, 1953, 4446],
  ['58-60', 47.6, 81.2, 2736, 1989, 4518],
  ['61-64', 50, 85.2, 2808, 2043, 4635],
  ['65-68', 52.4, 89.2, 2880, 2088, 4752],
  ['69-72', 56, 96, 2952, 2142, 4878],
  ['73-76', 58, 100, 3024, 2196, 4995],
  ['77-80', 60, 102, 3096, 2250, 5112],
  ['81-84', 62, 106, 3168, 2304, 5229],
  ['85-88', 64, 110, 3240, 2349, 5346],
  ['89-92', 66, 114, 3312, 2403, 5472],
  ['93-96', 70, 120, 3375, 2448, 5571],
  ['97-100', 72, 124, 3447, 2502, 5688],
  ['101-105', 74, 126, 3537, 2565, 5841],
  ['106-110', 78, 134, 3627, 2637, 5985],
  ['111-115', 80, 136, 3717, 2700, 6138],
  ['116-120', 82, 140, 3807, 2763, 6282],
  ['121-125', 86, 148, 3897, 2826, 6435],
  ['126-130', 88, 150, 3987, 2898, 6579],
  ['131-135', 92, 158, 4068, 2952, 6714],
  ['136-140', 94, 160, 4158, 3015, 6867],
  ['141-145', 98, 168, 4248, 3087, 7011],
  ['146-150', 100, 170, 4338, 3150, 7164],
  ['151-160', 106, 182, 4518, 3276, 7461],
  ['161-170', 112, 192, 4689, 3402, 7740],
  ['171-180', 116, 198, 4869, 3537, 8037],
  ['181-190', 122, 208, 5049, 3663, 8334],
  ['191-200', 128, 218, 5229, 3798, 8631],
  ['201-210', 134, 228, 5400, 3915, 8910],
  ['211-220', 138, 236, 5580, 4050, 9207],
  ['221-230', 142, 242, 5760, 4176, 9504],
  ['231-240', 148, 252, 5931, 4302, 9792],
  ['241-250', 152, 260, 6111, 4437, 10089]
];

// To and from the station Genève-Aéroport, tickets count more kilometres than passes. Between Genève and the airport a
// ticket counts 16 km, or 13 km without a longer journey, and a pass counts 6 km in both cases. So the pass is for 10 km
// less than the ticket, and for at least 6 km. No ticket is for less than 13 km.
// Tickets to and from Zürich Flughafen count more too, but the tariff does not say how many. The prices of SBB show that
// it depends on the direction: about 5 to 8 km from Olten, and nothing from St. Gallen.
// Source: Alliance SwissPass T603 (edition 13.12.2026, section 4.1)
const genevaAirport = { extraTicketKm: 10, lowestPassKm: 6, lowestTicketKm: 13 };

// The longest pass is for 250 km, so there it belongs to a ticket for up to 260 km. Longer tickets have no pass.
// Source: T601 (edition 13.12.2026, section 11)
type TicketTariffRow = [km: string, roundTripSecond: number, roundTripFirst: number];
const ticketsBeyondLongestPass: TicketTariffRow[] = [
  ['251-260', 158, 270]
];

const toKmRange = (km: string): number[] => km.split('-').map(Number);

/** The ticket prices of the tariff with the passes for the same journey to or from Geneva airport. These can be two for a ticket price. */
const genevaAirportTariff = [
  ...streckenaboTariff.map(([km, roundTripSecond, roundTripFirst]): TicketTariffRow => [km, roundTripSecond, roundTripFirst]),
  ...ticketsBeyondLongestPass
]
  .filter(([km]) => toKmRange(km)[0] >= genevaAirport.lowestTicketKm)
  .flatMap(([km, roundTripSecond, roundTripFirst]) => {
    const [from, to] = toKmRange(km).map(ticketKm => Math.max(ticketKm - genevaAirport.extraTicketKm, genevaAirport.lowestPassKm));
    return streckenaboTariff
      .filter(([passKm]) => toKmRange(passKm)[0] <= to && toKmRange(passKm)[1] >= from)
      .map(([passKm, , , ...passes]): StreckenaboTariffRow => [passKm, roundTripSecond, roundTripFirst, ...passes]);
  });

/** Full price of a round trip and price of an annual Streckenabo for the same journey */
export interface StreckenaboPrice {
  roundTrip: number;
  annualPass: number;
  /**
   * Only where the tariff has a cheaper pass for the shorter of two distances with the same ticket price: 5-6 km instead
   * of 7-8 km, and several distances to and from Geneva airport
   */
  shorterDistancePass?: number;
}

// Tickets have one price for 5-8 km, where the pass has two: for 5-6 km and for 7-8 km. To and from Geneva airport, this
// happens for longer distances, because the passes are for other distances than the tickets. The ticket price does not tell
// which one a route has, so distances with the same ticket price count as one, with the higher price for the comparison.
// It can only be too high, so no pass looks cheaper than it is. An average would be a price that nobody pays.
const toStreckenaboPrices = (prices: StreckenaboPrice[]): StreckenaboPrice[] =>
  [...new Set(prices.map(price => price.roundTrip))].map(roundTrip => {
    const passes = prices.filter(price => price.roundTrip === roundTrip).map(price => price.annualPass);
    const annualPass = Math.max(...passes);
    return passes.length > 1 ? { roundTrip, annualPass, shorterDistancePass: Math.min(...passes) } : { roundTrip, annualPass };
  });

const toPriceTables = (tariff: StreckenaboTariffRow[]) => ({
  secondClass: toStreckenaboPrices(tariff.map(([, roundTrip, , annualPass]) => ({ roundTrip, annualPass }))),
  secondClassYouth: toStreckenaboPrices(tariff.map(([, roundTrip, , , annualPass]) => ({ roundTrip, annualPass }))),
  firstClass: toStreckenaboPrices(tariff.map(([, , roundTrip, , , annualPass]) => ({ roundTrip, annualPass })))
});

const streckenaboPrices = toPriceTables(streckenaboTariff);
const genevaAirportPrices = toPriceTables(genevaAirportTariff);

/** The price table for the class and the age of a traveller, from the shortest distance to the longest. Routes to and from Geneva airport have their own. */
export const getStreckenaboPrices = (ageGroup: AgeGroup, isFirstClass: boolean, isGenevaAirport: boolean = false): StreckenaboPrice[] => {
  const prices = isGenevaAirport ? genevaAirportPrices : streckenaboPrices;
  if (isFirstClass) {
    return prices.firstClass;
  }
  return ageGroup === 'kind' || ageGroup === 'jugend' ? prices.secondClassYouth : prices.secondClass;
};

// Special pricing variants (for future extension)
export interface FamiliaGAPrices {
  kind: { secondClass: number; firstClass: number; };
  jugend: { secondClass: number; firstClass: number; };
  erwachsene: { secondClass: number; firstClass: number; };
}

export const gaFamilia: FamiliaGAPrices = {
  kind: { secondClass: 740, firstClass: 2970 },      // GA Familia Kind
  jugend: { secondClass: 1010, firstClass: 3000 },    // GA Familia Jugend  
  erwachsene: { secondClass: 2400, firstClass: 3765 } // GA Familia Erwachsene
};

// The contract for an annual GA runs for at least six months, with yearly and with monthly payment, and renews itself.
// After that it can be cancelled with one month's notice, always to the end of a month of the subscription. This needs no
// reason.
// Sources: Alliance SwissPass T654 (edition 13.12.2026, sections 3.1.2.2, 4.5.1 and 4.5.2) and T600.9 (same edition,
// section 6.2.1.1)
export const MIN_MONTHS_OF_GA = 6;

// Whoever cancels a GA with yearly payment gets back what is left of its price after 9% for each month used, minus a fee.
// It is the same for every age, in both classes and for travellers with disabilities. After twelve months nothing is left.
// Only the GA for apprentices has rules of its own, and it is sold to companies. A GA with monthly payment needs no
// refund: it costs the monthly price for the months used, without a fee (T600.9, section 6.2.2.3).
// Sources: Alliance SwissPass T654 (edition 13.12.2026, section 4.5.3) and T600.9 (same edition, sections 1.4.1 for the
// fee, and 6.2.2.1)
export const cancelledGA = { percentPerMonth: 9, fee: 10 };

/** What happens to the price of an annual GA that is cancelled before the year is over */
export interface GARefund {
  /** The price for a whole year, due at the start */
  paid: number;
  /** The part of it that is left after the months used, before the fee */
  refund: number;
  fee: number;
  /** What the traveller gets back: the refund minus the fee */
  payout: number;
}

/** Only from `MIN_MONTHS_OF_GA` months on, and for less than twelve */
export const getGARefund = (ageGroup: AgeGroup, firstClass: boolean, monthsUsed: number): GARefund => {
  const paid = getGAPrice(ageGroup, firstClass);
  const refund = paid * (100 - cancelledGA.percentPerMonth * monthsUsed) / 100;
  return { paid, refund, fee: cancelledGA.fee, payout: refund - cancelledGA.fee };
};

// The annual GA with monthly payment
// Source: Alliance SwissPass T654 (edition 13.12.2026, section 13.2.1)
export const monthlyPricing = {
  ga: {
    kind: { secondClass: 170, firstClass: 270 },
    jugend: { secondClass: 265, firstClass: 415 },
    fuenfundzwanzig: { secondClass: 315, firstClass: 495 },
    erwachsene: { secondClass: 365, firstClass: 585 },
    senior: { secondClass: 295, firstClass: 465 },
    behinderung: { secondClass: 245, firstClass: 380 }
  }
};

// The GA for one month (GA-Monatskarte). Everyone can buy it, without a Halbtax and as often as they like. It has no
// minimum term and does not renew itself. There are only two age groups, and no lower price for seniors or disabilities.
// Source: Alliance SwissPass T654 (edition 13.12.2026, sections 11.5 and 13.2.5)
const oneMonthGAPrices: Record<'under25' | 'from25', GAPrice> = {
  under25: { secondClass: 310, firstClass: 520 }, // 6-24.99 years
  from25: { secondClass: 465, firstClass: 730 }   // 25+ years
};

// MyRide.ch Smart-Abo progressive bonus system
export interface MyRideCalculationResult {
  monthlyBill: number;
  secondClassBonus: number;
  firstClassBonus: number;
  smartAboFee: number;
  halbtaxCredit: number;
  totalTravelCosts: number;
  secondClassCosts: number;
  firstClassUpgradeCosts: number;
}

// MyRide.ch Smart-Abo constants
export const MYRIDE_SMART_ABO_FEE = 15; // CHF 15 monthly fee
export const MYRIDE_HALBTAX_CREDIT = 14; // CHF 14 monthly credit

// Calculate 2nd class progressive bonus
export function calculateMyRide2ndClassBonus(monthlyTravelCosts: number): number {
  let totalBonus = 0;
  let remainingCosts = monthlyTravelCosts;
  
  // Tier 1: First CHF 50 at 10%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 50);
    totalBonus += tierAmount * 0.10;
    remainingCosts -= tierAmount;
  }
  
  // Tier 2: Next CHF 100 (50-150) at 20%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 100);
    totalBonus += tierAmount * 0.20;
    remainingCosts -= tierAmount;
  }
  
  // Tier 3: Next CHF 100 (150-250) at 40%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 100);
    totalBonus += tierAmount * 0.40;
    remainingCosts -= tierAmount;
  }
  
  // Tier 4: Next CHF 100 (250-350) at 60%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 100);
    totalBonus += tierAmount * 0.60;
    remainingCosts -= tierAmount;
  }
  
  // Tier 5: Remaining amount (350+) at 80%
  if (remainingCosts > 0) {
    totalBonus += remainingCosts * 0.80;
  }
  
  return totalBonus;
}

// Calculate 1st class extra progressive bonus
export function calculateMyRide1stClassBonus(monthlyUpgradeCosts: number): number {
  let totalBonus = 0;
  let remainingCosts = monthlyUpgradeCosts;
  
  // Tier 1: First CHF 35 at 10%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 35);
    totalBonus += tierAmount * 0.10;
    remainingCosts -= tierAmount;
  }
  
  // Tier 2: Next CHF 70 (35-105) at 20%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 70);
    totalBonus += tierAmount * 0.20;
    remainingCosts -= tierAmount;
  }
  
  // Tier 3: Next CHF 70 (105-175) at 40%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 70);
    totalBonus += tierAmount * 0.40;
    remainingCosts -= tierAmount;
  }
  
  // Tier 4: Next CHF 70 (175-245) at 60%
  if (remainingCosts > 0) {
    const tierAmount = Math.min(remainingCosts, 70);
    totalBonus += tierAmount * 0.60;
    remainingCosts -= tierAmount;
  }
  
  // Tier 5: Remaining amount (245+) at 80%
  if (remainingCosts > 0) {
    totalBonus += remainingCosts * 0.80;
  }
  
  return totalBonus;
}

// Calculate MyRide.ch monthly bill
export function calculateMyRideMonthlyBill(
  monthlyTravelCosts: number,
  isFirstClass: boolean = false,
  hasHalbtax: boolean = false
): MyRideCalculationResult {
  // Split costs for 1st class travel (1.5x multiplier)
  let secondClassCosts: number;
  let firstClassUpgradeCosts: number;
  
  if (isFirstClass) {
    // 1st class total = 2nd class base × 1.5
    // Upgrade cost = 1st class total - 2nd class base = base × 0.5
    secondClassCosts = monthlyTravelCosts / 1.5;
    firstClassUpgradeCosts = monthlyTravelCosts - secondClassCosts;
  } else {
    secondClassCosts = monthlyTravelCosts;
    firstClassUpgradeCosts = 0;
  }
  
  // Calculate progressive bonuses
  const secondClassBonus = calculateMyRide2ndClassBonus(secondClassCosts);
  const firstClassBonus = calculateMyRide1stClassBonus(firstClassUpgradeCosts);
  
  // Apply Halbtax credit if applicable
  const halbtaxCredit = hasHalbtax ? MYRIDE_HALBTAX_CREDIT : 0;
  
  // Calculate final monthly bill
  const monthlyBill = monthlyTravelCosts
    - secondClassBonus
    - firstClassBonus
    + MYRIDE_SMART_ABO_FEE
    - halbtaxCredit;
  
  return {
    monthlyBill: Math.max(0, monthlyBill), // Ensure non-negative
    secondClassBonus,
    firstClassBonus,
    smartAboFee: MYRIDE_SMART_ABO_FEE,
    halbtaxCredit,
    totalTravelCosts: monthlyTravelCosts,
    secondClassCosts,
    firstClassUpgradeCosts
  };
}

// Calculate annual MyRide.ch cost
export function calculateMyRideAnnualCost(
  annualTravelCosts: number,
  isFirstClass: boolean = false,
  hasHalbtax: boolean = false
): number {
  const monthlyTravelCosts = annualTravelCosts / 12;
  const result = calculateMyRideMonthlyBill(monthlyTravelCosts, isFirstClass, hasHalbtax);
  return result.monthlyBill * 12;
}

// MyRide.ch comparison result
export interface MyRideComparison {
  status: 'worthwhile' | 'close' | 'expensive';
  ratio: number; // MyRide cost / best option cost
}

// Compare MyRide.ch against the best available option
export function compareMyRideAgainstBest(
  myRideCost: number,
  bestOptionCost: number
): MyRideComparison {
  const ratio = myRideCost / bestOptionCost;
  
  if (ratio <= 1.1) { // Within 10% of best option
    return { status: 'worthwhile', ratio };
  } else if (ratio <= 1.5) { // Within 50% of best option
    return { status: 'close', ratio };
  } else { // More than 50% above best option
    return { status: 'expensive', ratio };
  }
}

// Legacy function for backwards compatibility (deprecated)
export function isMyRideWorthwhile(
  annualTravelCosts: number,
  isFirstClass: boolean = false,
  hasHalbtax: boolean = false
): boolean {
  const myRideAnnualCost = calculateMyRideAnnualCost(annualTravelCosts, isFirstClass, hasHalbtax);
  
  // Conservative threshold: MyRide should save at least 10% compared to no subscription
  const savingsThreshold = annualTravelCosts * 0.9;
  
  return myRideAnnualCost < savingsThreshold && annualTravelCosts > 500; // Minimum travel threshold
}