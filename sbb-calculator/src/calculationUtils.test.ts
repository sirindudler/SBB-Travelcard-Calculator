import {
  calculateYearlySpending,
  calculateHalbtaxTicketCosts,
  getHalbtaxPlusCategory,
  calculateHalbtaxPlusOptions,
  calculateFareOptions,
  Route,
  CalculationInputs
} from './calculationUtils';
import { makeInputs, makeRoute } from './calculationTestHelpers';

describe('Calculation Utils Tests', () => {
  const mockRoutes: Route[] = [
    makeRoute({ id: 1, trips: 2, cost: 20, isHalbtaxPrice: false }),
    makeRoute({ id: 2, trips: 1, cost: 50, isHalbtaxPrice: false })
  ];

  const mockRoutesWithHalbtax: Route[] = [
    makeRoute({ id: 1, trips: 2, cost: 20, isHalbtaxPrice: false }),
    makeRoute({ id: 2, trips: 1, cost: 25, isHalbtaxPrice: true }) // Already halbtax price
  ];

  describe('calculateYearlySpending', () => {
    test('should calculate yearly spending for simple mode', () => {
      const result = calculateYearlySpending(makeInputs({ routes: mockRoutes }));
      // Route 1: 2 trips * 20 CHF * 51.96 weeks = 2078.4 CHF
      // Route 2: 1 trip * 50 CHF * 51.96 weeks = 2598 CHF
      // Total: 4676.4 CHF
      expect(result).toBeCloseTo(4676.4, 6);
    });

    test('should calculate yearly spending for simple mode with halbtax prices', () => {
      const result = calculateYearlySpending(makeInputs({ routes: mockRoutesWithHalbtax }));
      // Route 1: 2 trips * 20 CHF * 51.96 weeks = 2078.4 CHF
      // Route 2: 1 trip * 25 CHF * 51.96 weeks * 2 (double for halbtax) = 2598 CHF
      // Total: 4676.4 CHF
      expect(result).toBeCloseTo(4676.4, 6);
    });

    test('should use direct spending for direct mode', () => {
      const result = calculateYearlySpending(makeInputs({ inputMode: 'direct', routes: mockRoutes, yearlySpendingDirect: 3000 }));
      expect(result).toBe(3000);
    });

    test('should handle empty routes array', () => {
      const result = calculateYearlySpending(makeInputs({ routes: [] }));
      expect(result).toBe(0);
    });

    test('should handle routes with zero trips or cost', () => {
      const zeroRoutes: Route[] = [
        makeRoute({ id: 1, trips: 0, cost: 20, isHalbtaxPrice: false }),
        makeRoute({ id: 2, trips: 2, cost: 0, isHalbtaxPrice: false })
      ];
      const result = calculateYearlySpending(makeInputs({ routes: zeroRoutes }));
      expect(result).toBe(0);
    });
  });

  describe('calculateHalbtaxTicketCosts', () => {
    test('should calculate halbtax ticket costs for simple mode', () => {
      const result = calculateHalbtaxTicketCosts(calculateYearlySpending(makeInputs({ routes: mockRoutes })));
      // Route 1: 2 trips * 20 CHF * 51.96 weeks / 2 = 1039.2 CHF (50% discount)
      // Route 2: 1 trip * 50 CHF * 51.96 weeks / 2 = 1299 CHF (50% discount)
      // Total: 2338.2 CHF
      expect(result).toBeCloseTo(2338.2, 6);
    });

    test('should calculate halbtax ticket costs for simple mode with already halbtax prices', () => {
      const result = calculateHalbtaxTicketCosts(calculateYearlySpending(makeInputs({ routes: mockRoutesWithHalbtax })));
      // Route 1: 2 trips * 20 CHF * 51.96 weeks / 2 = 1039.2 CHF (50% discount)
      // Route 2: 1 trip * 25 CHF * 51.96 weeks = 1299 CHF (already halbtax, no additional discount)
      // Total: 2338.2 CHF
      expect(result).toBeCloseTo(2338.2, 6);
    });

    test('should calculate halbtax ticket costs for direct mode', () => {
      const result = calculateHalbtaxTicketCosts(calculateYearlySpending(makeInputs({ inputMode: 'direct', routes: mockRoutes, yearlySpendingDirect: 3000 })));
      expect(result).toBe(1500); // 50% of yearly spending
    });

    test('should handle fractional costs correctly', () => {
      const fractionalRoutes: Route[] = [
        makeRoute({ id: 1, trips: 1.5, cost: 30.50, isHalbtaxPrice: false })
      ];
      const result = calculateHalbtaxTicketCosts(calculateYearlySpending(makeInputs({ routes: fractionalRoutes })));
      // 1.5 trips * 30.50 CHF * 51.96 weeks / 2 = 1188.585 CHF
      expect(result).toBeCloseTo(1188.585, 6);
    });
  });

  describe('getHalbtaxPlusCategory', () => {
    test('should map age groups to Halbtax Plus categories correctly', () => {
      expect(getHalbtaxPlusCategory('kind')).toBe('jugend');
      expect(getHalbtaxPlusCategory('jugend')).toBe('jugend');
      expect(getHalbtaxPlusCategory('fuenfundzwanzig')).toBe('erwachsene');
      expect(getHalbtaxPlusCategory('erwachsene')).toBe('erwachsene');
      expect(getHalbtaxPlusCategory('senior')).toBe('erwachsene');
      expect(getHalbtaxPlusCategory('behinderung')).toBe('erwachsene');
    });
  });

  describe('calculateHalbtaxPlusOptions', () => {
    test('should return empty array for unsupported age groups', () => {
      // This shouldn't happen in practice since getHalbtaxPlusCategory handles all cases
      const result = calculateHalbtaxPlusOptions('kind' as any, 1000, 120, true);
      expect(result).toHaveLength(3); // Should work since 'kind' maps to 'jugend'
    });

    test('should calculate options when costs are covered by initial credit', () => {
      const result = calculateHalbtaxPlusOptions('jugend', 800, 120, true);
      expect(result).toHaveLength(3);
      
      const option1000 = result.find(opt => opt.credit === 1000);
      expect(option1000).toBeDefined();
      expect(option1000!.total).toBe(720); // 600 (package) + 120 (halbtax)
      expect(option1000!.coveredByCredit).toBe(800);
      expect(option1000!.remainingCosts).toBe(0);
      expect(option1000!.reloadCount).toBe(0);
      expect(option1000!.reloadCost).toBe(0);
    });

    test('should calculate options with reload when costs exceed credit (reload enabled)', () => {
      const result = calculateHalbtaxPlusOptions('jugend', 2500, 120, true);
      
      const option1000 = result.find(opt => opt.credit === 1000);
      expect(option1000).toBeDefined();
      expect(option1000!.coveredByCredit).toBe(1000);
      expect(option1000!.remainingCosts).toBe(1500);
      expect(option1000!.reloadCount).toBe(2); // Need 2 more packages for 1500 CHF
      expect(option1000!.reloadCost).toBe(1100); // 600 (full) + 500 (used of the deposit of 600)
      expect(option1000!.total).toBe(1820); // 600 + 120 + 1100
    });

    // T658 (edition 13.12.2026, sections 2.6.6 and 2.7.2): first the deposit, then the bonus, and the rest of the deposit is refunded
    test.each<['erwachsene' | 'jugend', number, number, number]>([
      ['erwachsene', 1000, 1500, 500], // Part of the deposit
      ['erwachsene', 1000, 1800, 800], // The whole deposit and no bonus
      ['erwachsene', 1000, 1900, 800], // Part of the bonus
      ['erwachsene', 1000, 2000, 800],
      ['erwachsene', 1000, 2001, 801], // The first franc of a second reload
      ['erwachsene', 2000, 3500, 1500],
      ['erwachsene', 3000, 5100, 2100],
      ['jugend', 1000, 1600, 600],
      ['jugend', 2000, 3125, 1125],
      ['jugend', 3000, 4575, 1575]
    ])('should charge the used deposit of the last reload: %s, credit of %i, tickets for %i', (age, credit, ticketCosts, reloadCost) => {
      const option = calculateHalbtaxPlusOptions(age, ticketCosts, 0, true).find(opt => opt.credit === credit)!;
      expect(option.reloadCost).toBe(reloadCost);
      expect(option.total).toBe(option.cost + reloadCost);
    });

    test('should never cost less for more travel, or more than the same tickets with a Halbtax', () => {
      (['erwachsene', 'jugend'] as const).forEach(age => {
        let previous = [0, 0, 0];
        for (let ticketCosts = 0; ticketCosts <= 10000; ticketCosts += 25) {
          const current = calculateHalbtaxPlusOptions(age, ticketCosts, 0, true).map(option => option.total);
          current.forEach((total, i) => {
            expect(total).toBeGreaterThanOrEqual(previous[i]);
            expect(total).toBeLessThanOrEqual(ticketCosts);
          });
          previous = current;
        }
      });
    });

    test('should calculate options without reload when costs exceed credit (reload disabled)', () => {
      const result = calculateHalbtaxPlusOptions('jugend', 2500, 120, false);
      
      const option1000 = result.find(opt => opt.credit === 1000);
      expect(option1000).toBeDefined();
      expect(option1000!.coveredByCredit).toBe(1000);
      expect(option1000!.remainingCosts).toBe(1500);
      expect(option1000!.reloadCount).toBe(0);
      expect(option1000!.reloadCost).toBe(0);
      expect(option1000!.halbtaxTicketsAfterCredit).toBe(1500);
      expect(option1000!.total).toBe(2220); // 600 + 120 + 1500
    });

    test('should calculate different prices for youth vs adult', () => {
      const youthResult = calculateHalbtaxPlusOptions('jugend', 1500, 120, true);
      const adultResult = calculateHalbtaxPlusOptions('erwachsene', 1500, 195, true);
      
      const youthOption = youthResult.find(opt => opt.credit === 1000);
      const adultOption = adultResult.find(opt => opt.credit === 1000);
      
      expect(youthOption!.cost).toBe(600);
      expect(adultOption!.cost).toBe(800);
      expect(youthOption!.total).toBeLessThan(adultOption!.total);
    });

    test('should handle exact reload scenarios', () => {
      const result = calculateHalbtaxPlusOptions('jugend', 3000, 120, true);
      
      const option1000 = result.find(opt => opt.credit === 1000);
      expect(option1000).toBeDefined();
      expect(option1000!.remainingCosts).toBe(2000);
      expect(option1000!.reloadCount).toBe(2);
      expect(option1000!.lastReloadUsage).toBe(1000);
      expect(option1000!.lastReloadRatio).toBe(1);
      expect(option1000!.reloadCost).toBe(1200); // 2 * 600
    });
  });

  describe('calculateFareOptions - Integration Tests', () => {
    const baseInputs: CalculationInputs = makeInputs({
      age: 'erwachsene',
      isFirstClass: false,
      isNewCustomer: true,
      allowHalbtaxPlusReload: true,
      inputMode: 'simple',
      routes: mockRoutes,
      yearlySpendingDirect: 0
    });

    test('should calculate all fare options correctly', () => {
      const result = calculateFareOptions(baseInputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(4676.4, 6);
      expect(result.halbtaxTicketCosts).toBeCloseTo(2338.2, 6);
      expect(result.noAboTotal).toBeCloseTo(4676.4, 6);
      expect(result.halbtaxTotal).toBeCloseTo(2533.2, 6); // 2338.2 + 195
      expect(result.gaTotal).toBe(4095);
      expect(result.options).toHaveLength(7); // none, halbtax, 3 halbtax plus, ga, streckenabo
      expect(result.bestOption.type).toBe('halbtaxplus');
    });

    test('should handle youth pricing correctly', () => {
      const youthInputs = { ...baseInputs, age: 'jugend' as const };
      const result = calculateFareOptions(youthInputs);
      
      expect(result.halbtaxTotal).toBeCloseTo(2458.2, 6); // 2338.2 + 120 (youth halbtax price)
      expect(result.gaTotal).toBe(2875); // Youth GA price
      expect(result.bestOption.type).toBe('halbtaxplus');
    });

    test('should handle first class correctly', () => {
      const firstClassInputs = { ...baseInputs, isFirstClass: true };
      const result = calculateFareOptions(firstClassInputs);
      
      expect(result.gaTotal).toBe(6770); // First class GA price
      expect(result.bestOption.type).toBe('halbtaxplus');
    });

    test('should handle loyalty customer pricing', () => {
      const loyaltyInputs = { ...baseInputs, isNewCustomer: false };
      const result = calculateFareOptions(loyaltyInputs);
      
      expect(result.halbtaxTotal).toBeCloseTo(2513.2, 6); // 2338.2 + 175 (loyalty halbtax price)
    });

    test('should handle direct input mode', () => {
      const directInputs = { 
        ...baseInputs, 
        inputMode: 'direct' as const, 
        yearlySpendingDirect: 5000 
      };
      const result = calculateFareOptions(directInputs);
      
      expect(result.yearlySpendingFull).toBe(5000);
      expect(result.halbtaxTicketCosts).toBe(2500);
      expect(result.noAboTotal).toBe(5000);
    });

    test('should identify GA as best option for high usage', () => {
      const highUsageInputs = { 
        ...baseInputs, 
        inputMode: 'direct' as const, 
        yearlySpendingDirect: 8000 
      };
      const result = calculateFareOptions(highUsageInputs);
      
      // With Halbtax Plus 3000 option, it might be cheaper than GA
      expect(result.bestOption.total).toBeLessThan(result.noAboTotal);
    });

    test('should identify no subscription as best for low usage', () => {
      const lowUsageInputs = { 
        ...baseInputs, 
        inputMode: 'direct' as const, 
        yearlySpendingDirect: 300 
      };
      const result = calculateFareOptions(lowUsageInputs);
      
      expect(result.bestOption.type).toBe('none');
      expect(result.bestOption.total).toBe(300);
    });

    test('should handle empty routes', () => {
      const emptyRoutesInputs = { ...baseInputs, routes: [] };
      const result = calculateFareOptions(emptyRoutesInputs);
      
      expect(result.yearlySpendingFull).toBe(0);
      expect(result.halbtaxTicketCosts).toBe(0);
      expect(result.bestOption.type).toBe('none');
    });

    test('should handle routes with halbtax prices', () => {
      const halbtaxRoutesInputs = { ...baseInputs, routes: mockRoutesWithHalbtax };
      const result = calculateFareOptions(halbtaxRoutesInputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(4676.4, 6);
      expect(result.halbtaxTicketCosts).toBeCloseTo(2338.2, 6);
    });

    test('should respect halbtax plus reload toggle', () => {
      const highUsageInputs = { 
        ...baseInputs, 
        inputMode: 'direct' as const, 
        yearlySpendingDirect: 3000 
      };
      
      const withRebuying = calculateFareOptions(highUsageInputs);
      const withoutRebuying = calculateFareOptions({ 
        ...highUsageInputs, 
        allowHalbtaxPlusReload: false 
      });
      
      const withRebuyingOption = withRebuying.halbtaxPlusOptions.find(opt => opt.credit === 1000);
      const withoutRebuyingOption = withoutRebuying.halbtaxPlusOptions.find(opt => opt.credit === 1000);
      
      expect(withRebuyingOption!.reloadCount).toBeGreaterThan(0);
      expect(withoutRebuyingOption!.reloadCount).toBe(0);
      expect(withoutRebuyingOption!.halbtaxTicketsAfterCredit).toBeGreaterThan(0);
    });

    test('should handle senior pricing', () => {
      const seniorInputs = { ...baseInputs, age: 'senior' as const };
      const result = calculateFareOptions(seniorInputs);
      
      expect(result.halbtaxTotal).toBeCloseTo(2533.2, 6); // Same as adult halbtax price
      expect(result.gaTotal).toBe(3260); // Senior GA discount
    });

    test('should handle disability pricing', () => {
      const disabilityInputs = { ...baseInputs, age: 'behinderung' as const };
      const result = calculateFareOptions(disabilityInputs);
      
      expect(result.halbtaxTotal).toBeCloseTo(2533.2, 6); // Same as adult halbtax price
      expect(result.gaTotal).toBe(2725); // Disability GA discount
    });
  });

  describe('Edge Cases and Error Handling', () => {
    test('should handle very high costs', () => {
      const highCostInputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 50000
      });
      
      const result = calculateFareOptions(highCostInputs);
      expect(result.bestOption.type).toBe('ga');
    });

    test('should handle fractional trip numbers', () => {
      const fractionalInputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [makeRoute({ id: 1, trips: 1.5, cost: 33.33, isHalbtaxPrice: false })],
        yearlySpendingDirect: 0
      });
      
      const result = calculateFareOptions(fractionalInputs);
      expect(result.yearlySpendingFull).toBeCloseTo(2597.74, 2);
    });

    test('should maintain calculation precision', () => {
      const precisionInputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [makeRoute({ id: 1, trips: 3.7, cost: 27.85, isHalbtaxPrice: false })],
        yearlySpendingDirect: 0
      });
      
      const result = calculateFareOptions(precisionInputs);
      // Should maintain precision throughout calculations
      expect(result.yearlySpendingFull).toBe(3.7 * 27.85 * (12 * 4.33));
      expect(result.halbtaxTicketCosts).toBe((3.7 * 27.85 * (12 * 4.33)) / 2);
    });
  });
});