import { calculateFareOptions, CalculationInputs } from './calculationUtils';
import { makeInputs, makeRoute } from './calculationTestHelpers';

describe('Real-World Scenario Tests', () => {
  describe('Commuter Scenarios', () => {
    test('Daily commuter - Zurich to Bern', () => {
      // Typical daily commuter: 5 trips per week, 112 CHF per trip
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 5, cost: 112, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(29097.6, 6); // 5 * 112 * 51.96
      expect(result.halbtaxTicketCosts).toBeCloseTo(14548.8, 6); // 50% discount
      expect(result.bestOption.type).toBe('ga'); // GA should be best for high usage, the Streckenabo costs CHF 4689
      expect(result.bestOption.total).toBe(4095); // GA adult second class
      
      // GA should save significant money
      const savings = result.noAboTotal - result.bestOption.total;
      expect(savings).toBeCloseTo(25002.6, 6);
    });

    test('Daily commuter - Basel to Bern', () => {
      const result = calculateFareOptions(makeInputs({ routes: [{ trips: 5, cost: 88 }] }));
      // Up to about 130 km the Streckenabo costs less than the GA for CHF 4095
      expect(result.bestOption).toMatchObject({ type: 'streckenabo', total: 3987, isEstimate: false, restCosts: 0 });
    });

    test('Part-time commuter - Zurich to Winterthur', () => {
      // Part-time: 3 trips per week, 25 CHF per trip
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 3, cost: 25, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(3897, 6); // 3 * 25 * 51.96
      expect(result.halbtaxTicketCosts).toBeCloseTo(1948.5, 6); // 50% discount
      expect(result.bestOption.type).toBe('halbtaxplus'); // Halbtax Plus likely best
      
      // Should be cheaper than GA
      expect(result.bestOption.total).toBeLessThan(result.gaTotal);
    });

    test('Weekend traveler - occasional trips', () => {
      // Weekend trips: 1 trip per week, 60 CHF per trip
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 1, cost: 60, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(3117.6, 6); // 1 * 60 * 51.96
      expect(result.halbtaxTicketCosts).toBeCloseTo(1558.8, 6); // 50% discount
      expect(result.bestOption.type).toBe('halbtaxplus'); // Halbtax Plus should be optimal
    });

    test('Student scenario - multiple short routes', () => {
      // Student with multiple short routes
      const inputs: CalculationInputs = makeInputs({
        age: 'jugend',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 4, cost: 8.5, isHalbtaxPrice: false }), // Local train
          makeRoute({ id: 2, trips: 2, cost: 15, isHalbtaxPrice: false }), // Regional train
          makeRoute({ id: 3, trips: 1, cost: 25, isHalbtaxPrice: false })  // Occasional long trip
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      const expectedYearly = (4 * 8.5 + 2 * 15 + 1 * 25) * 51.96; // 4624.44
      expect(result.yearlySpendingFull).toBeCloseTo(4624.44, 6);
      expect(result.halbtaxTicketCosts).toBeCloseTo(2312.22, 6);
      
      // Youth pricing should make Halbtax Plus attractive
      expect(result.bestOption.type).toBe('halbtaxplus');
      expect(result.bestOption.total).toBeLessThan(result.gaTotal);
    });
  });

  describe('Family Scenarios', () => {
    test('Parent with existing Halbtax - uses halbtax prices', () => {
      // Parent already has Halbtax, routes show halbtax prices
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: false, // Loyalty customer
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 3, cost: 22.5, isHalbtaxPrice: true }) // Already halbtax price
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.yearlySpendingFull).toBeCloseTo(7014.6, 6); // 3 * 22.5 * 51.96 * 2 (double for full price)
      expect(result.halbtaxTicketCosts).toBeCloseTo(3507.3, 6); // No additional discount
      expect(result.halbtaxTotal).toBeCloseTo(3682.3, 6); // 3507.3 + 175 (loyalty price)
    });

    test('Senior citizen - reduced GA pricing', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'senior',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 2, cost: 45, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.gaTotal).toBe(3260); // Senior GA discount
      expect(result.gaTotal).toBeLessThan(4095); // Cheaper than adult GA
      
      const expectedYearly = 2 * 45 * 51.96; // 4676.4
      expect(result.yearlySpendingFull).toBeCloseTo(4676.4, 6);
      
      // For moderate usage, GA might be attractive due to senior discount
      if (result.bestOption.type === 'ga') {
        expect(result.bestOption.total).toBe(3260);
      }
    });

    test('Person with disability - special pricing', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'behinderung',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 3, cost: 35, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.gaTotal).toBe(2725); // Disability GA discount
      expect(result.gaTotal).toBeLessThan(4095); // Significant discount vs adult
      
      const expectedYearly = 3 * 35 * 51.96; // 5455.8
      expect(result.yearlySpendingFull).toBeCloseTo(5455.8, 6);
      
      // With disability discount, GA should be competitive
      expect(result.bestOption.total).toBeLessThan(result.noAboTotal);
    });

    test('25-year-old - transition pricing', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'fuenfundzwanzig',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 2, cost: 30, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      // 25-year-olds use adult pricing for Halbtax/GA but get different Halbtax Plus
      expect(result.gaTotal).toBe(3535); // Special 25-year-old GA price
      expect(result.halbtaxTotal).toBeCloseTo(1753.8, 6); // 1558.8 + 195 (adult halbtax price)
      
      // Should still have access to adult Halbtax Plus options
      expect(result.halbtaxPlusOptions.length).toBe(3);
    });
  });

  describe('Business Travel Scenarios', () => {
    test('Business traveler - first class preference', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: true,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 3, cost: 89, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.gaTotal).toBe(6770); // First class GA
      expect(result.gaTotal).toBeGreaterThan(4095); // More expensive than second class
      
      const expectedYearly = 3 * 89 * 51.96; // 13873.32
      expect(result.yearlySpendingFull).toBeCloseTo(13873.32, 6);
      
      // For high usage with first class, should save money vs no subscription
      expect(result.bestOption.total).toBeLessThan(result.noAboTotal);
    });

    test('Irregular business travel - direct cost input', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 4500
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.yearlySpendingFull).toBe(4500);
      expect(result.halbtaxTicketCosts).toBe(2250);
      expect(result.halbtaxTotal).toBe(2445); // 2250 + 195
      
      // Should be close competition between Halbtax Plus and GA
      expect(result.bestOption.total).toBeLessThan(result.gaTotal);
    });
  });

  describe('Edge Cases and Boundary Conditions', () => {
    test('Break-even point analysis - Halbtax vs No Subscription', () => {
      // Find the point where Halbtax becomes worthwhile
      const halbtaxPrice = 195; // Adult new customer
      const breakEvenYearly = halbtaxPrice * 2; // 390 CHF yearly spending
      
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: breakEvenYearly
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.noAboTotal).toBe(390);
      expect(result.halbtaxTotal).toBe(390); // 195 (ticket cost) + 195 (halbtax)
      
      // At break-even, both options should be equal
      expect(Math.abs(result.noAboTotal - result.halbtaxTotal!)).toBeLessThan(1);
    });

    test('Break-even point analysis - GA vs Halbtax', () => {
      // Find point where GA becomes better than Halbtax
      const gaPrice = 4095;
      const halbtaxPrice = 195;
      // GA becomes worthwhile when halbtax tickets + halbtax price >= GA price
      // So ticket costs should be around 3900, meaning yearly spending ~7800
      
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 7800
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.gaTotal).toBe(4095);
      expect(result.halbtaxTotal).toBe(4095); // 3900 + 195
      
      // At the break-even point, the best option should save money
      expect(result.bestOption.total).toBeLessThanOrEqual(result.gaTotal);
      expect(result.gaTotal).toBeLessThanOrEqual(result.halbtaxTotal!);
    });

    test('Very low usage - no subscription optimal', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 100
      });

      const result = calculateFareOptions(inputs);
      
      expect(result.bestOption.type).toBe('none');
      expect(result.bestOption.total).toBe(100);
      expect(result.halbtaxTotal).toBe(245); // 50 + 195
    });

    test('Halbtax Plus reload boundary conditions', () => {
      // Test exact reload amounts
      const inputs: CalculationInputs = makeInputs({
        age: 'jugend',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 4000 // Needs 1000 + 3000 more
      });

      const result = calculateFareOptions(inputs);
      
      const option1000 = result.halbtaxPlusOptions.find(opt => opt.credit === 1000);
      expect(option1000).toBeDefined();
      expect(option1000!.remainingCosts).toBe(1000); // After first 1000
      expect(option1000!.reloadCount).toBe(1); // Need 1 more package
      expect(option1000!.lastReloadUsage).toBe(1000); // Need full package
      expect(option1000!.lastReloadRatio).toBe(1);
    });

    test('Mixed route types - some with halbtax prices', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 2, cost: 20, isHalbtaxPrice: false }), // Regular price
          makeRoute({ id: 2, trips: 1, cost: 15, isHalbtaxPrice: true }),  // Already halbtax
          makeRoute({ id: 3, trips: 1, cost: 40, isHalbtaxPrice: false })  // Regular price
        ],
        yearlySpendingDirect: 0
      });

      const result = calculateFareOptions(inputs);
      
      // Route 1: 2 * 20 * 51.96 = 2078.4 yearly
      // Route 2: 1 * 15 * 51.96 * 2 = 1558.8 yearly (double for full price)
      // Route 3: 1 * 40 * 51.96 = 2078.4 yearly
      // Total: 5715.6
      expect(result.yearlySpendingFull).toBeCloseTo(5715.6, 6);
      
      // Halbtax costs:
      // Route 1: 1039.2 (50% of 2078.4)
      // Route 2: 779.4 (no additional discount)
      // Route 3: 1039.2 (50% of 2078.4)
      // Total: 2857.8
      expect(result.halbtaxTicketCosts).toBeCloseTo(2857.8, 6);
    });

    test('Youth vs Adult Halbtax Plus comparison', () => {
      const youthInputs: CalculationInputs = makeInputs({
        age: 'jugend',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 2000
      });

      const adultInputs: CalculationInputs = makeInputs({
        ...youthInputs,
        age: 'erwachsene'
      });

      const youthResult = calculateFareOptions(youthInputs);
      const adultResult = calculateFareOptions(adultInputs);

      // Youth should get better deals
      const youthBest = youthResult.bestOption;
      const adultBest = adultResult.bestOption;

      if (youthBest.type === 'halbtaxplus' && adultBest.type === 'halbtaxplus') {
        expect(youthBest.total).toBeLessThan(adultBest.total);
      }

      // Youth Halbtax is also cheaper
      expect(youthResult.halbtaxTotal).toBeLessThan(adultResult.halbtaxTotal!);
    });
  });

  describe('Regression Tests', () => {
    test('Ensure calculations are deterministic', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'simple',
        routes: [
          makeRoute({ id: 1, trips: 2.5, cost: 33.33, isHalbtaxPrice: false })
        ],
        yearlySpendingDirect: 0
      });

      const result1 = calculateFareOptions(inputs);
      const result2 = calculateFareOptions(inputs);

      expect(result1).toEqual(result2);
    });

    test('Verify option ordering is stable', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 3000
      });

      const result = calculateFareOptions(inputs);

      // Options should be in expected order
      expect(result.options[0].type).toBe('none');
      expect(result.options[1].type).toBe('halbtax');
      expect(result.options[2].type).toBe('halbtaxplus');
      expect(result.options[3].type).toBe('halbtaxplus');
      expect(result.options[4].type).toBe('halbtaxplus');
      expect(result.options[5].type).toBe('ga');
    });

    test('Best option selection is correct', () => {
      const inputs: CalculationInputs = makeInputs({
        age: 'erwachsene',
        isFirstClass: false,
        isNewCustomer: true,
        allowHalbtaxPlusReload: true,
        inputMode: 'direct',
        routes: [],
        yearlySpendingDirect: 3000
      });

      const result = calculateFareOptions(inputs);

      // Best option should have the lowest total
      const minTotal = Math.min(...result.options.map(opt => opt.total));
      expect(result.bestOption.total).toBe(minTotal);

      // Verify manually
      const actualBest = result.options.reduce((best, current) => 
        current.total < best.total ? current : best
      );
      expect(result.bestOption).toEqual(actualBest);
    });
  });
});