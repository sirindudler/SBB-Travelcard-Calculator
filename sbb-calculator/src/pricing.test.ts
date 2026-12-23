import {
  sbbPricing,
  getPricing,
  getHalbtaxPrice,
  getGAPrice,
  getHalbtaxPlusOptions,
  getHalbtaxPlusBonus,
  getAgeGroupFromAge,
  getAgeGroupWithoutDisability,
  AgeGroup,
  HalbtaxAgeGroup,
  HalbtaxPlusOption,
  getGARefund,
  getMonthlyGAPrice,
  getOneMonthGAPrice,
  gaFamilia,
  dogPrices,
  bikePrices,
  getStreckenaboPrices,
  STRECKENABO_MONTHS_PER_ANNUAL_PRICE,
  isHalbtaxAvailable,
  lowestRoundTripPrices,
  paysReducedPrice
} from './pricing';

describe('SBB Pricing Tests', () => {
  describe('getStreckenaboPrices', () => {
    const adults = getStreckenaboPrices('erwachsene', false);
    const young = getStreckenaboPrices('jugend', false);
    const firstClass = getStreckenaboPrices('erwachsene', true);
    const monthly = (annualPass: number) => annualPass / STRECKENABO_MONTHS_PER_ANNUAL_PRICE;
    // Without the error of the binary fractions, which would round up to the next step
    const roundUp = (value: number, step: number) => Math.ceil(Number((value / step).toFixed(6))) * step;

    test('should cover the distances from 1 to 250 km', () => {
      // T650 (edition 13.12.2026), section 4.2.1, and T601 (same edition), section 11
      expect(adults[0]).toEqual({ roundTrip: 6.6, annualPass: 639 });
      expect(young[0]).toEqual({ roundTrip: 6.6, annualPass: 468 });
      expect(firstClass[0]).toEqual({ roundTrip: 11.2, annualPass: 1062 });
      expect(adults[adults.length - 1]).toEqual({ roundTrip: 152, annualPass: 6111 });
      expect(young[young.length - 1]).toEqual({ roundTrip: 152, annualPass: 4437 });
      expect(firstClass[firstClass.length - 1]).toEqual({ roundTrip: 260, annualPass: 10089 });
      // 54 distances, of which 5-6 km and 7-8 km have the same ticket price
      [adults, young, firstClass].forEach(prices => expect(prices).toHaveLength(53));
    });

    test('should have both passes for 5-8 km, where tickets have one price', () => {
      expect(adults[1]).toEqual({ roundTrip: 8, annualPass: 900, shorterDistancePass: 765 });
      expect(young[1]).toEqual({ roundTrip: 8, annualPass: 657, shorterDistancePass: 558 });
      expect(firstClass[1]).toEqual({ roundTrip: 13.6, annualPass: 1485, shorterDistancePass: 1269 });
      // Every other ticket price belongs to one pass
      [adults, young, firstClass].forEach(prices =>
        expect(prices.filter(price => price.shorterDistancePass !== undefined)).toEqual([prices[1]])
      );
    });

    test('should have monthly passes for whole francs', () => {
      // T650, sections 4.1.5 and 4.1.7: monthly prices are rounded up to whole francs, and an annual pass costs nine of them
      [adults, young, firstClass].flat().forEach(({ annualPass, shorterDistancePass = annualPass }) => {
        expect(Number.isInteger(monthly(annualPass))).toBe(true);
        expect(Number.isInteger(monthly(shorterDistancePass))).toBe(true);
      });
    });

    test('should follow the rules of the tariff at every distance', () => {
      adults.forEach(({ roundTrip, annualPass }, index) => {
        // T601, sections 10.1.2 and 10.2.1: 1.70 times the 2nd class, rounded up to CHF 0.20 and from CHF 28 to CHF 1
        const single = roundTrip / 2;
        const singleFirst = roundUp(single * 1.7, single < 28 ? 0.2 : 1);
        // The lowest price is CHF 5.60, and the rule would give 5.80
        expect(firstClass[index].roundTrip).toBeCloseTo(index === 0 ? 11.2 : singleFirst * 2, 6);
        expect(young[index].roundTrip).toBe(roundTrip);

        // T650, sections 4.1.4 and 4.1.5: shares of the monthly pass for adults, rounded up to whole francs
        expect(monthly(firstClass[index].annualPass)).toBe(roundUp(monthly(annualPass) * 1.65, 1));
        expect(monthly(young[index].annualPass)).toBe(roundUp(monthly(annualPass) * 0.725, 1));
      });
    });

    test('should rise from row to row', () => {
      [adults, young, firstClass].forEach(prices =>
        prices.slice(1).forEach((price, index) => {
          expect(price.roundTrip).toBeGreaterThan(prices[index].roundTrip);
          expect(price.annualPass).toBeGreaterThan(prices[index].annualPass);
        })
      );
    });

    test('should have a price for young people from 6 to 24.99 years in 2nd class only', () => {
      expect(getStreckenaboPrices('kind', false)).toBe(young);
      (['fuenfundzwanzig', 'senior', 'behinderung'] as AgeGroup[]).forEach(age =>
        expect(getStreckenaboPrices(age, false)).toBe(adults)
      );
      (['kind', 'jugend', 'senior'] as AgeGroup[]).forEach(age => expect(getStreckenaboPrices(age, true)).toBe(firstClass));
    });

    // T603 (edition 13.12.2026), section 4.1
    describe('to and from Geneva airport', () => {
      const at = (roundTrip: number, ageGroup: AgeGroup = 'erwachsene', isFirstClass = false) =>
        getStreckenaboPrices(ageGroup, isFirstClass, true).find(price => price.roundTrip === roundTrip);

      test.each<[string, number, number, number | undefined]>([
        // Pass prices that SBB shows for these routes, nine times the monthly price
        ['Bern, 185 km for tickets and 175 km for passes', 122, 4869, undefined],
        ['Fribourg, 149 and 139 km', 100, 4158, undefined],
        ['Lausanne, 80 and 70 km', 60, 2952, 2880],
        // The pass for 141 km is the one for the shorter distance
        ['Neuchâtel, 151 and 141 km', 106, 4338, 4248]
      ])('should have the pass for %s', (_, roundTrip, annualPass, shorterDistancePass) => {
        expect(at(roundTrip)).toEqual({ roundTrip, annualPass, shorterDistancePass });
      });

      test('should be for 6 km at least', () => {
        expect(at(13.2)).toEqual({ roundTrip: 13.2, annualPass: 765 }); // 13 km for tickets from Genève
        expect(at(14.8)).toEqual({ roundTrip: 14.8, annualPass: 765 });
        expect(at(16.4)).toEqual({ roundTrip: 16.4, annualPass: 900 }); // 17-18 km, so 7-8 km
        // No ticket is cheaper than the one from Genève
        expect(getStreckenaboPrices('erwachsene', false, true)[0].roundTrip).toBe(13.2);
      });

      // T601, section 11: tickets for 251-260 km
      test('should have the longest pass for tickets of up to 260 km', () => {
        expect(at(152)).toEqual({ roundTrip: 152, annualPass: 5931 }); // 241-250 km, so 231-240 km
        expect(at(158)).toEqual({ roundTrip: 158, annualPass: 6111 }); // 251-260 km, so 241-250 km
        expect(at(158, 'jugend')).toEqual({ roundTrip: 158, annualPass: 4437 });
        expect(at(270, 'erwachsene', true)).toEqual({ roundTrip: 270, annualPass: 10089 });
        // The next ticket is for 261-270 km, and there is no pass for 251-260 km
        const lastOf = (isFirstClass: boolean, isGenevaAirport: boolean) =>
          getStreckenaboPrices('erwachsene', isFirstClass, isGenevaAirport).slice(-1)[0];
        expect(lastOf(false, true).roundTrip).toBe(158);
        expect(lastOf(true, true).roundTrip).toBe(270);
        // Other routes keep the range of the passes
        expect(lastOf(false, false)).toEqual({ roundTrip: 152, annualPass: 6111 });
        expect(lastOf(true, false)).toEqual({ roundTrip: 260, annualPass: 10089 });
      });

      test('should have a table for each age and class', () => {
        expect(at(122, 'jugend')).toEqual({ roundTrip: 122, annualPass: 3537 });
        expect(at(122, 'kind')).toEqual({ roundTrip: 122, annualPass: 3537 });
        expect(at(208, 'jugend', true)).toEqual({ roundTrip: 208, annualPass: 8037 });
      });

      test('should never cost more than the pass for the distance of the ticket', () => {
        ([['erwachsene', false], ['jugend', false], ['erwachsene', true]] as const).forEach(([ageGroup, isFirstClass]) => {
          const others = getStreckenaboPrices(ageGroup, isFirstClass);
          // Without the last one, because no pass is for the distance of its ticket
          const prices = getStreckenaboPrices(ageGroup, isFirstClass, true).slice(0, -1);
          expect(prices.map(price => price.roundTrip)).toEqual(others.slice(-prices.length).map(price => price.roundTrip));
          prices.forEach(({ annualPass, shorterDistancePass = 0 }, index) => {
            expect(annualPass).toBeLessThan(others.slice(-prices.length)[index].annualPass);
            expect(shorterDistancePass).toBeLessThan(annualPass);
          });
        });
      });
    });
  });

  describe('Reduced prices', () => {
    test('should be for children only without a subscription', () => {
      // T600 (edition 13.12.2026), section 2.3.1
      expect(paysReducedPrice('kind')).toBe(true);
      (['jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'] as AgeGroup[])
        .forEach(age => expect(paysReducedPrice(age)).toBe(false));
    });

    test('should have the lowest prices of the tariff', () => {
      // T601 (edition 13.12.2026), section 10.2.1
      expect(lowestRoundTripPrices).toEqual({ full: 6.6, reduced: 3.4 });
      expect(getStreckenaboPrices('erwachsene', false)[0].roundTrip).toBe(lowestRoundTripPrices.full);
      // In 1st class the lowest reduced price is CHF 5.60, half of the lowest full price
      expect(getStreckenaboPrices('erwachsene', true)[0].roundTrip / 2).toBe(5.6);
    });
  });

  describe('getPricing', () => {
    test('should return pricing structure', () => {
      const pricing = getPricing();
      expect(pricing).toBeDefined();
      expect(pricing.halbtax).toBeDefined();
      expect(pricing.ga).toBeDefined();
      expect(pricing.halbtaxPlus).toBeDefined();
    });

    test('should return same pricing as sbbPricing constant', () => {
      const pricing = getPricing();
      expect(pricing).toEqual(sbbPricing);
    });
  });

  describe('getHalbtaxPrice', () => {
    test('should return correct new customer prices for all age groups', () => {
      expect(getHalbtaxPrice('jugend', true)).toBe(120);
      expect(getHalbtaxPrice('fuenfundzwanzig', true)).toBe(195);
      expect(getHalbtaxPrice('erwachsene', true)).toBe(195);
      expect(getHalbtaxPrice('senior', true)).toBe(195);
      expect(getHalbtaxPrice('behinderung', true)).toBe(195);
    });

    test('should return correct loyalty prices for all age groups', () => {
      expect(getHalbtaxPrice('jugend', false)).toBe(100);
      expect(getHalbtaxPrice('fuenfundzwanzig', false)).toBe(175);
      expect(getHalbtaxPrice('erwachsene', false)).toBe(175);
      expect(getHalbtaxPrice('senior', false)).toBe(175);
      expect(getHalbtaxPrice('behinderung', false)).toBe(175);
    });

    test('should not exist for children', () => {
      // T654 (edition 13.12.2026), sections 5.2 and 5.3.2.1: from 16 years
      expect(isHalbtaxAvailable('kind')).toBe(false);
      expect(sbbPricing.halbtax).not.toHaveProperty('kind');
      (['jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'] as AgeGroup[])
        .forEach(age => expect(isHalbtaxAvailable(age)).toBe(true));
    });

    test('should default to new customer price when no boolean provided', () => {
      expect(getHalbtaxPrice('erwachsene')).toBe(195);
      expect(getHalbtaxPrice('jugend')).toBe(120);
    });
  });

  // Alliance SwissPass T654, edition 13.12.2026
  describe('other fares', () => {
    test('should return correct monthly GA prices', () => {
      const prices = (['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'] as AgeGroup[])
        .map(age => [getMonthlyGAPrice(age, false), getMonthlyGAPrice(age, true)]);
      expect(prices).toEqual([[170, 270], [265, 415], [315, 495], [365, 585], [295, 465], [245, 380]]);
    });

    test('should return correct prices for the GA for one month', () => {
      const prices = (['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior'] as AgeGroup[])
        .map(age => [getOneMonthGAPrice(age), getOneMonthGAPrice(age, true)]);
      expect(prices).toEqual([[310, 520], [310, 520], [465, 730], [465, 730], [465, 730]]);
      // Travellers with disabilities pay the price for their age
      expect([true, false].map(isUnder25 => getOneMonthGAPrice(getAgeGroupWithoutDisability('behinderung', isUnder25)))).toEqual([310, 465]);
    });

    // T600.9 (edition 13.12.2026), section 6.2.2.1
    test('should give back a part of the annual GA that depends on the months used', () => {
      const percentLeft = [6, 7, 8, 9, 10, 11].map(months => getGARefund('erwachsene', false, months).refund / 4095 * 100);
      [46, 37, 28, 19, 10, 1].forEach((percent, index) => expect(percentLeft[index]).toBeCloseTo(percent, 6));
      // The fee is the same for every price (section 1.4.1)
      (['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'] as AgeGroup[]).forEach(age => [false, true].forEach(isFirstClass => {
        const paid = getGAPrice(age, isFirstClass);
        expect(getGARefund(age, isFirstClass, 8)).toEqual({
          paid, refund: expect.closeTo(paid * 0.28, 6), fee: 10, payout: expect.closeTo(paid * 0.28 - 10, 6)
        });
      }));
    });

    test('should have correct GA Familia prices', () => {
      expect(gaFamilia).toEqual({
        kind: { secondClass: 740, firstClass: 2970 },
        jugend: { secondClass: 1010, firstClass: 3000 },
        erwachsene: { secondClass: 2400, firstClass: 3765 }
      });
    });

    test('should have correct dog and bike pass prices', () => {
      expect(dogPrices).toEqual({ dayPass: 27, monthlyPass: 65, annualPass: 370 });
      expect(bikePrices).toEqual({ dayPass: 16, annualPass: 280 });
    });
  });

  describe('getGAPrice', () => {
    test('should return correct second class prices for all age groups', () => {
      expect(getGAPrice('kind', false)).toBe(1780);
      expect(getGAPrice('jugend', false)).toBe(2875);
      expect(getGAPrice('fuenfundzwanzig', false)).toBe(3535);
      expect(getGAPrice('erwachsene', false)).toBe(4095);
      expect(getGAPrice('senior', false)).toBe(3260);
      expect(getGAPrice('behinderung', false)).toBe(2725);
    });

    test('should return correct first class prices for all age groups', () => {
      expect(getGAPrice('kind', true)).toBe(2955);
      expect(getGAPrice('jugend', true)).toBe(4610);
      expect(getGAPrice('fuenfundzwanzig', true)).toBe(5730);
      expect(getGAPrice('erwachsene', true)).toBe(6770);
      expect(getGAPrice('senior', true)).toBe(5260);
      expect(getGAPrice('behinderung', true)).toBe(4320);
    });

    test('should default to second class when no boolean provided', () => {
      expect(getGAPrice('erwachsene')).toBe(4095);
      expect(getGAPrice('jugend')).toBe(2875);
    });
  });

  describe('getHalbtaxPlusOptions', () => {
    test('should return correct options for youth', () => {
      const options = getHalbtaxPlusOptions('jugend');
      expect(options).toEqual({
        '1000': { cost: 600, credit: 1000 },
        '2000': { cost: 1125, credit: 2000 },
        '3000': { cost: 1575, credit: 3000 }
      });
    });

    test('should return correct options for adults', () => {
      const options = getHalbtaxPlusOptions('erwachsene');
      expect(options).toEqual({
        '1000': { cost: 800, credit: 1000 },
        '2000': { cost: 1500, credit: 2000 },
        '3000': { cost: 2100, credit: 3000 }
      });
    });

    test('should return different options for youth vs adults', () => {
      const youthOptions = getHalbtaxPlusOptions('jugend');
      const adultOptions = getHalbtaxPlusOptions('erwachsene');
      expect(youthOptions['1000'].cost).toBeLessThan(adultOptions['1000'].cost);
    });
  });

  describe('getHalbtaxPlusBonus', () => {
    test('should calculate correct bonus for youth', () => {
      expect(getHalbtaxPlusBonus('jugend', '1000')).toBe(400); // 1000 - 600
      expect(getHalbtaxPlusBonus('jugend', '2000')).toBe(875); // 2000 - 1125
      expect(getHalbtaxPlusBonus('jugend', '3000')).toBe(1425); // 3000 - 1575
    });

    test('should calculate correct bonus for adults', () => {
      expect(getHalbtaxPlusBonus('erwachsene', '1000')).toBe(200); // 1000 - 800
      expect(getHalbtaxPlusBonus('erwachsene', '2000')).toBe(500); // 2000 - 1500
      expect(getHalbtaxPlusBonus('erwachsene', '3000')).toBe(900); // 3000 - 2100
    });

    test('should return 0 for invalid credit amount', () => {
      expect(getHalbtaxPlusBonus('jugend', '5000')).toBe(0);
      expect(getHalbtaxPlusBonus('erwachsene', '999')).toBe(0);
    });

    test('should verify youth gets better bonus than adults', () => {
      const youthBonus = getHalbtaxPlusBonus('jugend', '1000');
      const adultBonus = getHalbtaxPlusBonus('erwachsene', '1000');
      expect(youthBonus).toBeGreaterThan(adultBonus);
    });
  });

  describe('getAgeGroupFromAge', () => {
    test('should throw error for children under 6', () => {
      expect(() => getAgeGroupFromAge(5)).toThrow('Children under 6 travel free');
      expect(() => getAgeGroupFromAge(0)).toThrow('Children under 6 travel free');
      expect(() => getAgeGroupFromAge(-1)).toThrow('Children under 6 travel free');
    });

    test('should return "kind" for children 6-15', () => {
      expect(getAgeGroupFromAge(6)).toBe('kind');
      expect(getAgeGroupFromAge(10)).toBe('kind');
      expect(getAgeGroupFromAge(15)).toBe('kind');
    });

    test('should return "jugend" for youth 16-24', () => {
      expect(getAgeGroupFromAge(16)).toBe('jugend');
      expect(getAgeGroupFromAge(20)).toBe('jugend');
      expect(getAgeGroupFromAge(24)).toBe('jugend');
    });

    test('should return "fuenfundzwanzig" for exactly 25 years old', () => {
      expect(getAgeGroupFromAge(25)).toBe('fuenfundzwanzig');
    });

    test('should return "erwachsene" for adults 26-63', () => {
      expect(getAgeGroupFromAge(26)).toBe('erwachsene');
      expect(getAgeGroupFromAge(40)).toBe('erwachsene');
      expect(getAgeGroupFromAge(63)).toBe('erwachsene');
    });

    test('should return "senior" for seniors 65+', () => {
      expect(getAgeGroupFromAge(65)).toBe('senior');
      expect(getAgeGroupFromAge(70)).toBe('senior');
      expect(getAgeGroupFromAge(90)).toBe('senior');
    });

    test('should handle edge case for age 64', () => {
      // Age 64 can be either adult or senior depending on gender
      // The function returns adult for 64, which is correct for the general case
      expect(getAgeGroupFromAge(64)).toBe('erwachsene');
    });
  });

  describe('Pricing Structure Validation', () => {
    test('should have all required age groups in halbtax pricing', () => {
      const ageGroups: HalbtaxAgeGroup[] = ['jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'];
      ageGroups.forEach(ageGroup => {
        expect(sbbPricing.halbtax[ageGroup]).toBeDefined();
        expect(sbbPricing.halbtax[ageGroup].newCustomer).toBeGreaterThan(0);
        expect(sbbPricing.halbtax[ageGroup].loyaltyPrice).toBeGreaterThan(0);
        expect(sbbPricing.halbtax[ageGroup].loyaltyPrice).toBeLessThanOrEqual(sbbPricing.halbtax[ageGroup].newCustomer);
      });
    });

    test('should have all required age groups in GA pricing', () => {
      const ageGroups: AgeGroup[] = ['kind', 'jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'];
      ageGroups.forEach(ageGroup => {
        expect(sbbPricing.ga[ageGroup]).toBeDefined();
        expect(sbbPricing.ga[ageGroup].secondClass).toBeGreaterThan(0);
        expect(sbbPricing.ga[ageGroup].firstClass).toBeGreaterThan(0);
        expect(sbbPricing.ga[ageGroup].firstClass).toBeGreaterThan(sbbPricing.ga[ageGroup].secondClass);
      });
    });

    test('should have valid Halbtax Plus options', () => {
      const categories: ('jugend' | 'erwachsene')[] = ['jugend', 'erwachsene'];
      const creditAmounts = ['1000', '2000', '3000'];
      
      categories.forEach(category => {
        creditAmounts.forEach(credit => {
          const option = sbbPricing.halbtaxPlus[category][credit];
          expect(option).toBeDefined();
          expect(option.cost).toBeGreaterThan(0);
          expect(option.credit).toBe(parseInt(credit));
          expect(option.credit).toBeGreaterThan(option.cost); // Credit should provide value
        });
      });
    });

    test('should have youth prices lower than adult prices for Halbtax Plus', () => {
      const creditAmounts = ['1000', '2000', '3000'];
      creditAmounts.forEach(credit => {
        const youthCost = sbbPricing.halbtaxPlus.jugend[credit].cost;
        const adultCost = sbbPricing.halbtaxPlus.erwachsene[credit].cost;
        expect(youthCost).toBeLessThan(adultCost);
      });
    });
  });

  describe('Price Consistency Tests', () => {
    test('should have consistent pricing hierarchy for GA', () => {
      // Generally, prices should increase with age until senior discounts kick in
      const secondClassPrices = [
        sbbPricing.ga.kind.secondClass,        // 1780
        sbbPricing.ga.jugend.secondClass,      // 2875
        sbbPricing.ga.fuenfundzwanzig.secondClass, // 3535
        sbbPricing.ga.erwachsene.secondClass,  // 4095
        sbbPricing.ga.senior.secondClass       // 3260 (discount for seniors)
      ];
      
      expect(secondClassPrices[0]).toBeLessThan(secondClassPrices[1]); // kind < jugend
      expect(secondClassPrices[1]).toBeLessThan(secondClassPrices[2]); // jugend < 25
      expect(secondClassPrices[2]).toBeLessThan(secondClassPrices[3]); // 25 < erwachsene
      expect(secondClassPrices[4]).toBeLessThan(secondClassPrices[3]); // senior < erwachsene
    });

    test('should have loyalty prices lower than new customer prices', () => {
      const ageGroups: HalbtaxAgeGroup[] = ['jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'];
      ageGroups.forEach(ageGroup => {
        expect(sbbPricing.halbtax[ageGroup].loyaltyPrice)
          .toBeLessThan(sbbPricing.halbtax[ageGroup].newCustomer);
      });
    });

    test('should have disability pricing equal to adult pricing', () => {
      expect(sbbPricing.halbtax.behinderung.newCustomer).toBe(sbbPricing.halbtax.erwachsene.newCustomer);
      expect(sbbPricing.halbtax.behinderung.loyaltyPrice).toBe(sbbPricing.halbtax.erwachsene.loyaltyPrice);
      expect(sbbPricing.ga.behinderung.secondClass).toBeLessThan(sbbPricing.ga.erwachsene.secondClass);
      expect(sbbPricing.ga.behinderung.firstClass).toBeLessThan(sbbPricing.ga.erwachsene.firstClass);
    });
  });
});