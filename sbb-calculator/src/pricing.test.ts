import {
  sbbPricing,
  getPricing,
  getHalbtaxPrice,
  getGAPrice,
  getHalbtaxPlusOptions,
  getHalbtaxPlusBonus,
  getAgeGroupFromAge,
  AgeGroup,
  HalbtaxAgeGroup,
  HalbtaxPlusOption,
  getMonthlyGAPrice,
  gaFamilia,
  dogPrices,
  bikePrices,
  getStreckenaboShare,
  getTicketShare,
  isHalbtaxAvailable
} from './pricing';

describe('SBB Pricing Tests', () => {
  describe('getStreckenaboShare', () => {
    // Monthly passes for 2nd class in CHF for adults and young people, T650 (edition 13.12.2026), section 4.2.1
    test.each([
      [71, 52], [114, 83], [182, 132], [234, 170], [258, 188], [304, 221], [383, 278], [482, 350], [679, 493]
    ])('should turn CHF %d for adults into CHF %d for young people', (adult, young) => {
      expect(Math.ceil(adult * getStreckenaboShare('jugend', false))).toBe(young);
      expect(Math.ceil(adult * getStreckenaboShare('kind', false))).toBe(young);
      expect(adult * getStreckenaboShare('fuenfundzwanzig', false)).toBe(adult);
    });
  });

  describe('getTicketShare', () => {
    test('should be half the price for children only', () => {
      // T600 (edition 13.12.2026), section 2.3.1
      expect(getTicketShare('kind')).toBe(0.5);
      (['jugend', 'fuenfundzwanzig', 'erwachsene', 'senior', 'behinderung'] as AgeGroup[])
        .forEach(age => expect(getTicketShare(age)).toBe(1));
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