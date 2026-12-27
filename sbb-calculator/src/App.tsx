import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Calculator, Train, CreditCard, ToggleLeft, ToggleRight, Plus, Trash2, Globe, User, MapPin, Clock, Banknote, ExternalLink, ChevronDown, ChevronUp, Star, Linkedin, Github, Link, FileText, Upload, Download, Search, Coffee, Mountain, ArrowRight } from 'lucide-react';
import { Language, useTranslation } from './translations';
import { getPricing, AgeGroup as PricingAgeGroup, PriceStructure, getAgeGroupWithoutDisability, getHalbtaxPrice, getGAPrice, getGANightPrice, isGANightEligible, isHalbtaxAvailable, dogPrices, bikePrices, JUNIOR_CARD_PRICE, LOWEST_REDUCED_SINGLE_PRICE, MIN_MONTHS_OF_GA, cancelledGA } from './pricing';
import { BasicOption, BudgetFrequency, CalculationInputs, CalculationResults as FareResults, ComparedOptions, HalbtaxPlusDetails, InputMode, Route as FareRoute, StreckenaboOption, SubscriptionOption, calculateBreakEvenPoints, calculateFareOptions, calculateRouteTicketCosts, calculateSavingsPercent, calculateYearlySpending } from './calculationUtils';
import { PurchaseLinks, getStoredLinks, getSbbTimetableLink, getSbbOrderHistoryLink, getJuniorCardLink, creatorLinks } from './links';
import { detectLanguage } from './utils/detectLanguage';
import { AmountInput } from './components/AmountInput';
import { Faq } from './components/Faq';
// Import new utilities (keeping existing functionality)
import { RouteColorScheme, routeColorSchemes, getColorScheme } from './utils/colorSchemes';
import { formatCurrency } from './utils/formatters';
import { isGenevaAirport } from './utils/airportStations';
import { getLocalDate, getTomorrowInSwitzerland } from './utils/dates';
import { parseSbbPdfText } from './utils/parseSbbPdf';

// Types for better TypeScript
type AgeGroup = PricingAgeGroup; // Use the same type from pricing

// RouteColorScheme now imported from utils

interface Route extends FareRoute {
  /** Null until the user edits it, so that the default name follows the language */
  name: string | null;
  from: string;
  to: string;
  colorScheme: RouteColorScheme;
  /** The price that ×2 turned into `cost`. Null when the user typed `cost`. */
  doubledFrom: number | null;
}

/** ×2 can be too much for the lowest reduced price, and the right price does not follow from it */
const isDoubledPriceUnclear = ({ isHalbtaxPrice, doubledFrom }: Route): boolean =>
  isHalbtaxPrice && doubledFrom !== null && doubledFrom <= LOWEST_REDUCED_SINGLE_PRICE;

/** `shortName` is for the mobile summary bar. Only names with several parts, and those of a GA for some months, are shorter there. */
type NamedOption = SubscriptionOption<Route> & { name: string; shortName: string };

/** What the name of a GA depends on */
type GAResults = Pick<ComparedOptions, 'gaType' | 'gaMonthsUsed' | 'gaRefund' | 'gaTicketCosts' | 'gaHalbtaxPrice'>;

interface CalculationResults extends FareResults<Route> {
  options: NamedOption[];
  bestOption: NamedOption;
}

// Remove duplicate interfaces - now imported from pricing.ts

interface SBBCalculatorProps {}

// Track router link clicks in code: Umami's data-umami-event attribute on links
// cancels the click and reloads the page, which drops client-side state
const trackEvent = (event: string) => {
  (window as any).umami?.track(event);
};

/** Resolutions for the PDF export. The first one is Full HD quality, the others are for pages that are too long for it. */
const EXPORT_SCALES = [2.5, 1.5, 1];

/** What a canvas without any pixels, or one that is too large for the browser, returns as its data URL */
const EMPTY_IMAGE = 'data:,';

const SBBCalculator: React.FC<SBBCalculatorProps> = () => {
  // Use imported color schemes (refactored)
  const getColorSchemeForRoute = useCallback((routeIndex: number): RouteColorScheme => {
    return getColorScheme(routeIndex);
  }, []);

  const [age, setAge] = useState<AgeGroup>('erwachsene');
  const [inputMode, setInputMode] = useState<InputMode>('simple');
  const [language, setLanguage] = useState<Language>(detectLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const [isFirstClass, setIsFirstClass] = useState<boolean>(false);
  const [isUnder25, setIsUnder25] = useState<boolean>(false); // Only for travellers with disabilities
  const [hasExistingHalbtax, setHasExistingHalbtax] = useState<boolean>(false);
  const [getFreeHalbtax, setGetFreeHalbtax] = useState<boolean>(false);
  const [hasHundePass, setHasHundePass] = useState<boolean>(false);
  const [hasVeloPass, setHasVeloPass] = useState<boolean>(false);
  const [isHalbtaxSettingsExpanded, setIsHalbtaxSettingsExpanded] = useState<boolean>(false);
  const [allowHalbtaxPlusReload, setAllowHalbtaxPlusReload] = useState<boolean>(true);
  const purchaseLinks = useMemo((): PurchaseLinks => getStoredLinks(language), [language]);
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());
  const [resultsInView, setResultsInView] = useState<boolean>(false);
  const [lookupOpenIds, setLookupOpenIds] = useState<Set<number>>(new Set());
  const toggleLookup = useCallback((routeId: number) => {
    setLookupOpenIds(prev => {
      const next = new Set(prev);
      next.has(routeId) ? next.delete(routeId) : next.add(routeId);
      return next;
    });
  }, []);
  const [isAdditionalInfoExpanded, setIsAdditionalInfoExpanded] = useState<boolean>(false);
  
  // Simple input - Strecken (Array)
  const [routes, setRoutes] = useState<Route[]>([
    { id: 1, name: null, from: '', to: '', trips: 2, cost: 20, isHalbtaxPrice: false, colorScheme: getColorScheme(0), durationMonths: 12, frequencyType: 'weekly', isGANightEligible: false, doubledFrom: null }
  ]);
  
  // Direct input
  const [yearlySpendingDirect, setYearlySpendingDirect] = useState<number | ''>(2500);
  const [directIsHalbtaxPrice, setDirectIsHalbtaxPrice] = useState<boolean>(false);
  
  // PDF input
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfTotal, setPdfTotal] = useState<number | null>(null);
  const [pdfIsHalbtaxPrice, setPdfIsHalbtaxPrice] = useState<boolean>(false);
  const [pdfProcessing, setPdfProcessing] = useState<boolean>(false);
  /** Translation key */
  const [pdfError, setPdfError] = useState<string | null>(null);
  
  // Additional travel budget (for route-based input)
  const [additionalBudget, setAdditionalBudget] = useState<number | ''>(0);
  const [additionalBudgetFrequency, setAdditionalBudgetFrequency] = useState<BudgetFrequency>('yearly');
  const [additionalBudgetExpanded, setAdditionalBudgetExpanded] = useState<boolean>(false);
  const [additionalBudgetIsHalbtax, setAdditionalBudgetIsHalbtax] = useState<boolean>(false);
  const [additionalBudgetIsGANight, setAdditionalBudgetIsGANight] = useState<boolean>(false);
  
  const [results, setResults] = useState<CalculationResults | null>(null);

  // PDF export. The ref also stops a second click that comes before the button is disabled
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const isExportRunning = useRef<boolean>(false);

  // Use translation hook
  const t = useTranslation(language);

  // For everything but the GA, whose price for travellers with disabilities does not depend on their age
  const ageForPrices = getAgeGroupWithoutDisability(age, isUnder25);

  // Children pay the reduced price without a Halbtax and cannot buy one, so they need other texts than everyone else
  const isChild = age === 'kind';
  const hasYearlyBudget = additionalBudgetFrequency === 'yearly' && Number(additionalBudget) > 0;
  const priceAlreadyReduced = isChild ? 'alreadyChildPrices' : 'priceAlreadyHalbtax';
  const reducedRoutesCount = routes.filter(route => route.isHalbtaxPrice).length;
  const isBudgetConverted = !isChild && additionalBudgetIsHalbtax && Number(additionalBudget) > 0;
  const activeSettings = [!isChild && hasExistingHalbtax, !isChild && getFreeHalbtax, hasHundePass, hasVeloPass].filter(Boolean).length;

  // Get pricing data from external pricing file
  const prices: PriceStructure = getPricing();

  // Format currency helper
  const formatCurrency = useCallback((amount: number): string => {
    return `CHF ${Math.round(amount).toLocaleString('de-CH')}`;
  }, []);

  /** With Rappen, for amounts that the reader adds up */
  const formatExactCurrency = useCallback((amount: number): string =>
    `CHF ${amount.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, []);

  /** Marks amounts that depend on the estimated price of a Streckenabo */
  const getEstimateSign = (isEstimate: boolean): string => isEstimate ? '≈ ' : '';
  const formatEstimate = (amount: number, isEstimate: boolean): string => `${getEstimateSign(isEstimate)}${formatCurrency(amount)}`;

  const getRouteName = useCallback((route: Route): string => route.name ?? `${t('route')} ${route.id}`, [t]);
  const getRouteLabel = useCallback((route: Route): string =>
    route.from && route.to
      ? t('routeFromTo', { from: route.from, to: route.to })
      : getRouteName(route).trim() || `${t('route')} ${routes.findIndex(r => r.id === route.id) + 1}`,
  [routes, t, getRouteName]);

  const formatMonths = useCallback((count: number): string => `${count} ${t(count === 1 ? 'month' : 'months')}`, [t]);

  // Lines for the Halbtax Plus top-ups. The last one is only partial when it is not used up completely
  const renderReloads = (
    { reloadCount, lastReloadRatio, reloadCost }: Pick<HalbtaxPlusDetails, 'reloadCount' | 'lastReloadRatio' | 'reloadCost'>,
    packageCost: number
  ) => {
    const fullReloads = lastReloadRatio === 1 ? reloadCount : reloadCount - 1;
    // A partial top-up is never rounded to a full or an empty one
    const partialPercent = Math.min(99, Math.max(1, Math.round(lastReloadRatio * 100)));
    return (
      <>
        {fullReloads > 0 && (
          <div>{t('reloadFull', { count: fullReloads, cost: formatCurrency(fullReloads * packageCost) })}</div>
        )}
        {fullReloads < reloadCount && (
          <div>{t('reloadPartial', { percent: partialPercent, cost: formatCurrency(reloadCost - fullReloads * packageCost) })}</div>
        )}
        <div className="font-medium">{t('reloadTotal', { cost: formatCurrency(reloadCost) })}</div>
      </>
    );
  };

  // Export results to PDF using html2canvas
  const exportToPDF = useCallback(async () => {
    if (!results || isExportRunning.current) return;

    isExportRunning.current = true;
    setIsExporting(true);
    try {
      // Loaded on demand to keep them out of the main bundle, and before scrolling so that a
      // slow download cannot come between the scroll and the capture
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ]);

      // Scroll to top to ensure we capture from the beginning
      window.scrollTo(0, 0);
      
      // Wait for scroll and any animations to complete
      await new Promise(resolve => setTimeout(resolve, 500));

      // Get the main app container
      const appElement = document.getElementById('root') || document.body;
      
      const capture = (scale: number) => html2canvas(appElement, {
        scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        logging: false,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        foreignObjectRendering: true, // Better text rendering
        removeContainer: false,
        imageTimeout: 0,
        ignoreElements: (element: Element) => {
          // Skip any problematic elements that might cause issues
          return element.tagName === 'IFRAME' || element.tagName === 'SCRIPT';
        },
        onclone: (clonedDoc: Document) => {
          // Ensure all content is visible in the cloned document
          const clonedBody = clonedDoc.body;
          clonedBody.style.height = 'auto';
          clonedBody.style.overflow = 'visible';
          clonedBody.style.transform = 'none';
          
          // Fix any elements that might be cut off
          const allElements = clonedBody.querySelectorAll('*');
          allElements.forEach((el: Element) => {
            const element = el as HTMLElement;
            if (element.style) {
              element.style.overflow = 'visible';
              element.style.height = 'auto';
              element.style.maxHeight = 'none';
              element.style.transform = 'none';
            }
          });
        }
      } as any);

      // Convert canvas to optimized image for reasonable file size. A canvas that is larger than the
      // browser allows stays empty, so a very long page is captured again with a lower resolution
      let canvas: HTMLCanvasElement | null = null;
      let imgData = EMPTY_IMAGE;
      for (const scale of EXPORT_SCALES) {
        canvas = await capture(scale);
        imgData = canvas.toDataURL('image/jpeg', 0.92); // High quality JPEG with compression
        if (imgData !== EMPTY_IMAGE) break;
      }
      if (!canvas || imgData === EMPTY_IMAGE) {
        // jsPDF would accept the empty image and save blank pages
        throw new Error('The page is too large to be captured');
      }

      // Create PDF with margins
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const margin = 10; // 10mm margin
      const pdfWidth = pdf.internal.pageSize.getWidth() - (margin * 2);
      const pdfHeight = pdf.internal.pageSize.getHeight() - (margin * 2);
      
      // Scale image to fit PDF width with margins
      const imgWidth = pdfWidth;
      const imgHeight = (canvas.height / canvas.width) * pdfWidth;

      // Calculate pages needed. The canvas is not empty, so this is a finite number
      const totalPages = Math.ceil(imgHeight / pdfHeight);
      
      // Add content to PDF pages
      for (let page = 0; page < totalPages; page++) {
        if (page > 0) {
          pdf.addPage();
        }
        
        // Show only the part of the image for this page, so that its neighbours do not appear in the margins
        pdf.rect(margin, margin, pdfWidth, pdfHeight, null).clip().discardPath();
        const yPosition = margin - (page * pdfHeight);
        pdf.addImage(imgData, 'JPEG', margin, yPosition, imgWidth, imgHeight);
      }

      // Save the PDF
      const fileName = `${t('exportPdfFileName')}_${getLocalDate()}.pdf`;
      pdf.save(fileName);

    } catch (error) {
      console.error('Error generating PDF:', error);
      alert(t('exportPdfError') || 'Error generating PDF. Please try again.');
    } finally {
      isExportRunning.current = false;
      setIsExporting(false);
    }
  }, [results, t]);

  // Get purchase link for option type
  const getPurchaseLink = useCallback((optionType: string, { gaType }: GAResults): string => {
    switch (optionType) {
      case 'halbtax':
        return purchaseLinks.halbtax;
      case 'halbtaxplus':
        return purchaseLinks.halbtaxPlus;
      case 'ga':
        return gaType === 'oneMonth' ? purchaseLinks.gaOneMonth : purchaseLinks.ga;
      case 'streckenabo':
        return purchaseLinks.streckenabo;
      default:
        return '';
    }
  }, [purchaseLinks]);

  // Toggle card expansion
  const toggleCardExpansion = useCallback((cardId: string) => {
    setExpandedCards(prev => {
      const newSet = new Set(prev);
      if (newSet.has(cardId)) {
        newSet.delete(cardId);
      } else {
        newSet.add(cardId);
      }
      return newSet;
    });
  }, []);


  // Process PDF file to extract total cost using PDF.js
  const processPdfFile = useCallback(async (file: File) => {
    setPdfProcessing(true);
    let errorKey = 'pdfErrorUnreadable';
    try {
      // Convert file to array buffer
      const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
      });

      // PDF.js is loaded on demand to keep it out of the main bundle
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
      GlobalWorkerOptions.workerSrc = `${import.meta.env.BASE_URL}pdf.worker.min.js`;

      // Load PDF document with PDF.js
      const pdf = await getDocument({ data: arrayBuffer }).promise;
      let fullText = '';

      // Extract text from all pages
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(' ');
        fullText += pageText + '\n';
      }

      const { found, tickets } = parseSbbPdfText(fullText);

      if (found === 0) {
        errorKey = 'pdfErrorNoEntries';
        throw new Error('No ticket entries found');
      }
      if (tickets.length === 0) {
        errorKey = 'pdfErrorNoTickets';
        throw new Error('No travel tickets found');
      }

      const total = tickets.reduce((sum, price) => sum + price, 0);

      setPdfTotal(total);
      return total;

    } catch (error) {
      console.error('Error processing PDF:', error);
      setPdfError(errorKey);
      setPdfTotal(null);
      return null;
    } finally {
      setPdfProcessing(false);
    }
  }, []);

  const fareInputs = useMemo((): CalculationInputs<Route> => ({
    age,
    isUnder25,
    isFirstClass,
    isNewCustomer: !hasExistingHalbtax,
    getFreeHalbtax,
    hasHundePass,
    hasVeloPass,
    allowHalbtaxPlusReload,
    inputMode,
    routes: routes.map(route => ({ ...route, isGenevaAirport: [route.from, route.to].some(isGenevaAirport) })),
    additionalBudget,
    additionalBudgetFrequency,
    additionalBudgetIsHalbtax,
    additionalBudgetIsGANight,
    yearlySpendingDirect,
    directIsHalbtaxPrice,
    pdfTotal,
    pdfIsHalbtaxPrice
  }), [age, isUnder25, inputMode, routes, yearlySpendingDirect, directIsHalbtaxPrice, hasExistingHalbtax, getFreeHalbtax, hasHundePass, hasVeloPass, allowHalbtaxPlusReload, isFirstClass, pdfTotal, pdfIsHalbtaxPrice, additionalBudget, additionalBudgetFrequency, additionalBudgetIsHalbtax, additionalBudgetIsGANight]);

  /** Says which GA it is, because their prices and conditions differ */
  const getGAName = useCallback(({ gaType, gaMonthsUsed: months = 0, gaRefund }: GAResults, isShort: boolean): string => {
    const toKey = (key: string): string => isShort ? `${key}Short` : key;
    switch (gaType) {
      case 'annual':
        return t('ga');
      case 'monthlyPayment':
        return t(toKey('gaMonthlyPayment'), { months });
      case 'oneMonth':
        // The full name contains the number twice
        return months === 1 ? t(toKey('gaOneMonth')) : t(toKey('gaOneMonths'), { months, count: months });
      case 'cancelled':
        // The whole price is due first, so the name says that the total counts on money back
        return t(toKey('gaCancelled'), { months, cost: formatExactCurrency(gaRefund?.payout ?? 0) });
    }
  }, [t, formatExactCurrency]);

  /** `compared` are the results that the option is part of. Only names with several parts, and those of a GA for some months, have a short form. */
  const getBasicOptionName = useCallback((option: BasicOption, compared: GAResults, isShort: boolean = false): string => {
    switch (option.type) {
      case 'none':
        return t('noSubscription');
      case 'halbtax':
        return t('halbtaxOnly');
      case 'halbtaxplus':
        return t('halbtaxPlus', { credit: option.credit });
      case 'ganight': {
        const details = option.gaNightDetails;
        if (details.complementary === 'halbtaxplus') {
          // Short like the Halbtax Plus options, whose name does not mention the Halbtax they need either
          const halbtax = isHalbtaxAvailable(age) && !isShort ? ` + ${t('halbtaxOnly')}` : '';
          return `${t('ganight')}${halbtax} + ${t('halbtaxPlus', { credit: details.credit })}`;
        }
        return details.complementary === 'halbtax' ? `${t('ganight')} + ${t('halbtaxOnly')}` : t('ganight');
      }
      case 'ga': {
        const ga = getGAName(compared, isShort);
        if (compared.gaTicketCosts > 0) {
          const key = compared.gaHalbtaxPrice === undefined ? 'gaPlusTickets' : 'gaPlusHalbtaxTickets';
          return t(isShort ? `${key}Short` : key, { ga, cost: formatCurrency(compared.gaTicketCosts) });
        }
        return ga;
      }
    }
  }, [age, t, getGAName, formatCurrency]);

  /** What pays for the travel that the Streckenabos do not cover */
  const getRestName = useCallback((rest: StreckenaboOption['rest'], compared: GAResults, isShort: boolean = false): string => {
    switch (rest.type) {
      case 'none':
        return t('tickets');
      case 'halbtax':
        return `${t('halbtax')} + ${t('tickets')}`;
      case 'halbtaxplus':
        return `${isHalbtaxAvailable(age) && !isShort ? `${t('halbtax')} + ` : ''}${getBasicOptionName(rest, compared)}`;
      case 'ganight':
        return getBasicOptionName(rest, compared, isShort);
    }
  }, [age, t, getBasicOptionName]);

  const getOptionName = useCallback((option: SubscriptionOption<Route>, compared: GAResults, isShort: boolean = false): string => {
    if (option.type !== 'streckenabo') {
      return getBasicOptionName(option, compared, isShort);
    }
    const passes = t(option.passes.length === 1 ? 'streckenabo' : 'streckenabos');
    return [
      isShort ? passes : `${passes} (${option.passes.map(pass => getRouteLabel(pass.route)).join(', ')})`,
      ...(option.restCosts > 0 ? [getRestName(option.rest, compared, isShort)] : [])
    ].join(' + ');
  }, [t, getBasicOptionName, getRestName, getRouteLabel]);

  // useCallback for functions passed to child components or used in effects
  const calculate = useCallback(() => {
    const fareResults = calculateFareOptions(fareInputs);

    const withName = (option: SubscriptionOption<Route>): NamedOption => ({
      ...option,
      name: getOptionName(option, fareResults),
      shortName: getOptionName(option, fareResults, true)
    });

    const options = fareResults.options.map(withName);
    setResults({
      ...fareResults,
      options,
      // The same object as in the list, so that options with the same total are told apart
      bestOption: options[fareResults.options.indexOf(fareResults.bestOption)]
    });
  }, [fareInputs, getOptionName]);

  useEffect(() => {
    calculate();
  }, [calculate]);

  // Track whether the results are on screen so the mobile summary bar can hide itself
  const hasResults = results !== null;
  useEffect(() => {
    const el = document.querySelector('[data-results-section]');
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setResultsInView(entry.isIntersecting),
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasResults, inputMode]);

  const scrollToResults = useCallback(() => {
    document.querySelector('[data-results-section]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Strecken-Management Funktionen
  const addRoute = useCallback(() => {
    const newId = Math.max(...routes.map(r => r.id)) + 1;
    const newColorScheme = getColorSchemeForRoute(routes.length);
    setRoutes(prev => [...prev, { id: newId, name: null, from: '', to: '', trips: 1, cost: 20, isHalbtaxPrice: false, colorScheme: newColorScheme, durationMonths: 12, frequencyType: 'weekly', isGANightEligible: false, doubledFrom: null }]);
  }, [routes, getColorSchemeForRoute]);

  const removeRoute = useCallback((id: number) => {
    if (routes.length > 1) {
      setRoutes(prev => prev.filter(r => r.id !== id));
    }
  }, [routes.length]);

  const updateRoute = useCallback((id: number, field: keyof Omit<Route, 'id' | 'doubledFrom'>, value: any) => {
    setRoutes(prev => prev.map(r => 
      r.id === id ? { ...r, [field]: value, doubledFrom: field === 'cost' ? null : r.doubledFrom } : r
    ));
  }, []);

  const doublePriceForRoute = useCallback((id: number) => {
    setRoutes(prev => prev.map(r => {
      if (r.id === id) {
        const currentCost = typeof r.cost === 'number' ? r.cost : parseFloat(r.cost as string) || 0;
        if (currentCost > 0) {
          return { ...r, cost: currentCost * 2, doubledFrom: r.doubledFrom ?? currentCost };
        }
      }
      return r;
    }));
  }, []);

  // The format sbb.ch has for its own links, without the station IDs that it puts after the names:
  // it searches for the names instead. "_" and "~" are separators, so names cannot contain them.
  // Without "reduction" it shows prices with Halbtax to everyone who is not logged in
  const generateSBBUrl = useCallback((from: string, to: string): string => {
    const stops = [from, to].map(name => encodeURIComponent(name.replace(/[_~]/g, ' ').trim())).join('~');
    return `${getSbbTimetableLink(language)}?stops=${stops}&day=${getTomorrowInSwitzerland()}&time=12_00&moment=dep&reduction=none`;
  }, [language]);

  const handleCheckSBBPrices = useCallback((from: string, to: string) => {
    if (from?.trim() && to?.trim()) {
      const url = generateSBBUrl(from.trim(), to.trim());
      window.open(url, '_blank');
    }
  }, [generateSBBUrl]);

  // Bar colour encodes how much more expensive an option is than the best one.
  const getOptionBarColor = useCallback((total: number, bestOptionTotal: number): string => {
    const increase = bestOptionTotal > 0 ? ((total - bestOptionTotal) / bestOptionTotal) * 100 : 0;
    if (increase <= 5) return 'bg-emerald-500';
    if (increase <= 30) return 'bg-amber-400';
    if (increase <= 75) return 'bg-orange-500';
    return 'bg-red-500';
  }, []);

  // The price of a Streckenabo can be an estimate, and then the page must not present the best option as a certain one
  const isBestEstimated = results?.bestOption.type === 'streckenabo' && results.bestOption.isEstimate;
  const bestOptionBadge = isBestEstimated ? `${t('bestOption')} (${t('estimate')})` : t('bestOption');
  const savings = results ? results.noAboTotal - results.bestOption.total : 0;

  const breakEven = results && isAdditionalInfoExpanded ? calculateBreakEvenPoints(fareInputs, results) : null;

  return (
    <>
      {/* Custom slider styles */}
      <style>
        {`
          input[type="range"] {
            -webkit-appearance: none;
            appearance: none;
          }
          
          input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: #ffffff;
            border: 3px solid currentColor;
            cursor: pointer;
            box-shadow: 0 2px 4px rgba(0,0,0,0.2);
            transition: all 0.2s ease;
          }
          
          input[type="range"]::-webkit-slider-thumb:hover {
            transform: scale(1.1);
            box-shadow: 0 4px 8px rgba(0,0,0,0.3);
          }
          
          input[type="range"]::-moz-range-thumb {
            width: 20px;
            height: 20px;
            border-radius: 50%;
            background: #ffffff;
            border: 3px solid currentColor;
            cursor: pointer;
            box-shadow: 0 2px 4px rgba(0,0,0,0.2);
            transition: all 0.2s ease;
          }
          
          input[type="range"]::-moz-range-thumb:hover {
            transform: scale(1.1);
            box-shadow: 0 4px 8px rgba(0,0,0,0.3);
          }
        `}
      </style>
      <header className="bg-sbb-red text-white">
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0 w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-white text-sbb-red flex items-center justify-center shadow-xs">
              <Train className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
            </div>
            <h1 className="text-base sm:text-2xl font-bold tracking-tight leading-snug">{t('title')}</h1>
          </div>

          {/* Language Selector */}
          <div className="flex items-center gap-2 shrink-0">
            <Globe className="w-4 h-4 text-white/80 hidden sm:block" aria-hidden="true" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              aria-label={t('selectLanguage')}
              className="w-[104px] sm:w-auto py-2 pl-2.5 sm:pl-3 pr-1 sm:pr-8 bg-white/15 hover:bg-white/25 border border-white/30 rounded-lg text-sm font-medium text-white transition-colors cursor-pointer [&>option]:text-slate-800"
              title={t('selectLanguage')}
            >
              <option value="en">English</option>
              <option value="de">Deutsch</option>
              <option value="fr">Français</option>
              <option value="it">Italiano</option>
              <option value="rm">Rumantsch</option>
            </select>
          </div>
        </div>
      </header>

      <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-8">
      <div className="space-y-6 sm:space-y-8 pb-8">
        {/* Visitor guide banner */}
        <RouterLink
          to="/visitors"
          state={{ language }}
          onClick={() => trackEvent('visitor-banner-click')}
          className="group flex items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl bg-linear-to-r from-sky-800 to-sky-600 text-white shadow-xs hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0 w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Mountain className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold">{t('visitorBannerTitle')}</div>
              <div className="text-sm text-sky-100">{t('visitorBannerText')}</div>
            </div>
          </div>
          <span className="hidden sm:inline-flex shrink-0 items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-sky-800 text-sm font-semibold">
            {t('visitorBannerButton')}
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
          <ArrowRight className="sm:hidden shrink-0 w-5 h-5" aria-hidden="true" />
        </RouterLink>

        {/* Passenger Category and Travel Class */}
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex flex-col lg:flex-row gap-4 sm:gap-6">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <User className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red" aria-hidden="true" />
                <label className="text-sm sm:text-base font-semibold text-slate-900">
                  {t('ageGroup')}
                </label>
              </div>
              <select 
                value={age} 
                onChange={(e) => setAge(e.target.value as AgeGroup)}
                className="w-full px-3 sm:px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sbb-red/30 focus:border-sbb-red bg-white text-slate-800 font-medium transition-all hover:border-slate-400 text-sm sm:text-base"
              >
                <option value="kind">{t('child')}</option>
                <option value="jugend">{t('youth')}</option>
                <option value="fuenfundzwanzig">{t('twentyFive')}</option>
                <option value="erwachsene">{t('adult')}</option>
                <option value="senior">{t('senior')}</option>
                <option value="behinderung">{t('disability')}</option>
              </select>
              {age === 'behinderung' && (
                <div className="mt-2 sm:mt-3">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <input
                      type="checkbox"
                      id="disability-under-25"
                      checked={isUnder25}
                      onChange={(e) => setIsUnder25(e.target.checked)}
                      className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                    />
                    <label htmlFor="disability-under-25" className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer flex-1">
                      {t('disabilityUnder25')}
                    </label>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{t('disabilityUnder16', { child: t('child') })}</p>
                </div>
              )}
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Star className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red" aria-hidden="true" />
                <label className="text-sm sm:text-base font-semibold text-slate-900">
                  {t('travelClass')}
                </label>
              </div>
              <select 
                value={isFirstClass ? 'first' : 'second'} 
                onChange={(e) => setIsFirstClass(e.target.value === 'first')}
                className="w-full px-3 sm:px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-sbb-red/30 focus:border-sbb-red bg-white text-slate-800 font-medium transition-all hover:border-slate-400 text-sm sm:text-base"
              >
                <option value="second">
                  {t('secondClass')}
                </option>
                <option value="first">
                  {t('firstClass')}
                </option>
              </select>
            </div>
          </div>

          {/* Additional Halbtax Settings and Subscriptions */}
          <div className="mt-4 bg-slate-50 rounded-xl border border-slate-200">
            <button
              onClick={() => setIsHalbtaxSettingsExpanded(!isHalbtaxSettingsExpanded)}
              className="w-full p-3 sm:p-4 flex items-center justify-between hover:bg-slate-100 rounded-xl transition-colors"
            >
              <div className="flex items-center gap-2 sm:gap-3">
                <CreditCard className="w-4 h-4 sm:w-5 sm:h-5 text-gray-600" />
                <span className="text-sm sm:text-base font-semibold text-gray-800">
                  {t(isChild ? 'extraSubscriptionsTitle' : 'halbtaxSettingsTitle')}
                </span>
                {activeSettings > 0 && (
                  <span className="px-2 py-0.5 bg-sbb-red text-white rounded-full text-xs font-semibold">
                    {activeSettings}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isHalbtaxSettingsExpanded ? (
                  <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5 text-gray-600" />
                ) : (
                  <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-gray-600" />
                )}
              </div>
            </button>

            {isHalbtaxSettingsExpanded && (
              <div className="px-3 sm:px-4 pb-3 sm:pb-4 border-t border-gray-200/50">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  {!isChild && (
                    <>
                      {/* Existing Halbtax Checkbox */}
                      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                        <div className="flex items-center gap-2 sm:gap-3 w-full">
                          <input
                            type="checkbox"
                            id="existing-halbtax"
                            checked={hasExistingHalbtax}
                            onChange={(e) => setHasExistingHalbtax(e.target.checked)}
                            className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                            disabled={getFreeHalbtax}
                          />
                          <label htmlFor="existing-halbtax" className={`text-xs sm:text-sm font-medium cursor-pointer flex-1 ${
                            getFreeHalbtax ? 'text-slate-400' : 'text-slate-800'
                          }`}>
                            <span className="flex items-center gap-2">
                              <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                              <span className="text-xs sm:text-sm">{t('hasExistingHalbtax')}</span>
                            </span>
                          </label>
                        </div>
                      </div>
                  
                      {/* Free Halbtax Checkbox */}
                      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                        <div className="flex items-center gap-2 sm:gap-3 w-full">
                          <input
                            type="checkbox"
                            id="free-halbtax"
                            checked={getFreeHalbtax}
                            onChange={(e) => {
                              setGetFreeHalbtax(e.target.checked);
                              if (e.target.checked) {
                                setHasExistingHalbtax(false);
                              }
                            }}
                            className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                          />
                          <label htmlFor="free-halbtax" className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer flex-1">
                            <span className="flex items-center gap-2">
                              <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                              <span className="text-xs sm:text-sm">{t('getFreeHalbtax')}</span>
                            </span>
                          </label>
                        </div>
                      </div>
                    </>
                  )}
                  
                  {/* Hunde-Pass Checkbox */}
                  <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <input
                        type="checkbox"
                        id="hunde-pass"
                        checked={hasHundePass}
                        onChange={(e) => setHasHundePass(e.target.checked)}
                        className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                      />
                      <label htmlFor="hunde-pass" className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm">{t('hundePass')} (CHF {dogPrices.annualPass})</span>
                        </span>
                      </label>
                    </div>
                  </div>
                  
                  {/* Velo-Pass Checkbox */}
                  <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                    <div className="flex items-center gap-2 sm:gap-3 w-full">
                      <input
                        type="checkbox"
                        id="velo-pass"
                        checked={hasVeloPass}
                        onChange={(e) => setHasVeloPass(e.target.checked)}
                        className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                      />
                      <label htmlFor="velo-pass" className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm">{t('veloPass')} (CHF {bikePrices.annualPass})</span>
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Eingabemodus Toggle */}
        <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-2 mb-3 sm:mb-4">
            <Calculator className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red" aria-hidden="true" />
            <label className="text-sm sm:text-base font-semibold text-slate-900">
              {t('costEstimation')}
            </label>
          </div>
          <div role="tablist" className="flex flex-row p-1 gap-1 bg-slate-100 rounded-xl mb-4 sm:mb-6 sm:w-fit">
            {([
              ['simple', MapPin, 'simpleInput'],
              ['direct', Banknote, 'directInput'],
              ['pdf', FileText, 'pdfInput'],
            ] as const).map(([mode, Icon, label]) => (
              <button
                key={mode}
                role="tab"
                aria-selected={inputMode === mode}
                onClick={() => setInputMode(mode)}
                className={`flex-1 sm:flex-none flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-5 py-2 sm:py-2.5 rounded-lg transition-all min-h-[52px] sm:min-h-[44px] text-xs sm:text-sm font-semibold leading-tight text-center ${
                  inputMode === mode
                    ? 'bg-white text-sbb-red shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t(label)}</span>
              </button>
            ))}
          </div>

          {isChild && (
            <div className="mb-4 sm:mb-6 p-3 space-y-2 text-xs sm:text-sm text-sky-900 bg-sky-50 border border-sky-200 rounded-xl">
              <p>{t('childPriceHint', { option: t(priceAlreadyReduced) })}</p>
              {/* Not an option to compare: whether a parent travels along is not known */}
              <p>
                {t('juniorCardHint', { cost: formatCurrency(JUNIOR_CARD_PRICE) })}{' '}
                <a
                  href={getJuniorCardLink(language)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline hover:text-sky-700"
                >
                  {t('juniorCardLink')}
                </a>
              </p>
            </div>
          )}

          {inputMode === 'simple' ? (
            <div className="space-y-4">
              {/* Dynamische Strecken */}
              {routes.map((route, index) => (
                <div key={route.id} className={`bg-linear-to-br ${route.colorScheme.bg} p-4 sm:p-6 rounded-xl border ${route.colorScheme.border} shadow-xs hover:shadow-md transition-shadow`}>
                  <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <div className="flex items-center gap-2 sm:gap-3">
                      <div className={`w-7 h-7 sm:w-8 sm:h-8 ${route.colorScheme.buttonBg} text-white rounded-full flex items-center justify-center font-bold text-xs sm:text-sm`}>
                        {index + 1}
                      </div>
                      <div className={`flex items-center gap-2 flex-1 min-w-0`}>
                        <MapPin className={`w-4 h-4 sm:w-5 sm:h-5 ${route.colorScheme.accent} shrink-0`} />
                        <input
                          type="text"
                          value={getRouteName(route)}
                          onChange={(e) => updateRoute(route.id, 'name', e.target.value)}
                          className={`bg-transparent border-b-2 border-dashed ${route.colorScheme.border200} focus:border-solid outline-hidden font-semibold ${route.colorScheme.text} text-base sm:text-lg placeholder-gray-400 min-w-0 flex-1 px-1 transition-all`}
                          placeholder={`${t('route')} ${index + 1}`}
                        />
                      </div>
                    </div>
                    {routes.length > 1 && (
                      <button
                        onClick={() => removeRoute(route.id)}
                        className="text-red-500 hover:text-red-700 p-2 rounded-lg hover:bg-red-50 transition-all transform hover:scale-110 min-h-[44px] min-w-[44px] flex items-center justify-center"
                        title={t('removeRoute')}
                      >
                        <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mb-4 items-stretch">
                    <div className="relative h-full flex flex-col justify-between">
                      <div>
                        <label className={`flex items-center gap-2 text-xs sm:text-sm font-semibold ${route.colorScheme.text} mb-2 sm:mb-3`}>
                          <Clock className="w-3 h-3 sm:w-4 sm:h-4" />
                          {route.frequencyType === 'weekly' ? t('tripsPerWeek') : t('tripsPerMonth')}
                        </label>
                        <AmountInput
                          value={route.trips}
                          onChange={(trips) => updateRoute(route.id, 'trips', trips)}
                          className={`w-full px-3 sm:px-4 py-3 border ${route.colorScheme.border300} rounded-xl focus:ring-2 ${route.colorScheme.focusRing} bg-white transition-all text-sm sm:text-base`}
                          placeholder={t('placeholderTrips')}
                        />
                        
                        {/* Frequency Toggle */}
                        <div className="mt-2">
                          <div className={`flex rounded-lg border-2 ${route.colorScheme.border200} overflow-hidden bg-white h-12`}>
                            <button
                              onClick={() => updateRoute(route.id, 'frequencyType', 'weekly')}
                              className={`flex-1 px-3 sm:px-4 py-3 text-xs sm:text-sm font-medium transition-all flex items-center justify-center ${
                                route.frequencyType === 'weekly'
                                  ? `${route.colorScheme.buttonBg} text-white`
                                  : 'bg-white text-gray-600 hover:bg-gray-50'
                              }`}
                            >
                              {t('weekly')}
                            </button>
                            <button
                              onClick={() => updateRoute(route.id, 'frequencyType', 'monthly')}
                              className={`flex-1 px-3 sm:px-4 py-3 text-xs sm:text-sm font-medium transition-all border-l-2 ${route.colorScheme.border200} flex items-center justify-center ${
                                route.frequencyType === 'monthly'
                                  ? `${route.colorScheme.buttonBg} text-white`
                                  : 'bg-white text-gray-600 hover:bg-gray-50'
                              }`}
                            >
                              {t('monthly')}
                            </button>
                          </div>
                        </div>
                      </div>
                      
                      <div className={`text-xs ${route.colorScheme.accent} mt-1 sm:mt-2 flex items-center gap-1`}>
                        <span>ℹ️</span>
                        <span className="text-xs">{route.frequencyType === 'weekly' ? t('tripsPerWeekHelp') : t('tripsPerMonthHelp')}</span>
                      </div>
                    </div>
                    <div className="relative h-full flex flex-col justify-between">
                      <div>
                        <label className={`flex items-center gap-2 text-xs sm:text-sm font-semibold ${route.colorScheme.text} mb-2 sm:mb-3`}>
                          <Banknote className="w-3 h-3 sm:w-4 sm:h-4" />
                          {t('costPerTrip')}
                        </label>
                        <div className="relative">
                          <span className={`absolute left-3 top-3 ${route.colorScheme.accent} font-medium text-sm sm:text-base`}>CHF</span>
                          <AmountInput
                            value={route.cost}
                            onChange={(cost) => updateRoute(route.id, 'cost', cost)}
                            className={`w-full pl-11 sm:pl-12 pr-20 sm:pr-24 py-3 border ${route.colorScheme.border300} rounded-xl focus:ring-2 ${route.colorScheme.focusRing} bg-white transition-all text-sm sm:text-base`}
                            placeholder={t('placeholderCost')}
                          />
                          <div className="absolute right-0 top-0 w-1/4 h-full">
                            <button
                              type="button"
                              onClick={() => doublePriceForRoute(route.id)}
                              disabled={!route.cost || (typeof route.cost === 'string' && route.cost === '') || Number(route.cost) === 0}
                              className={`w-full h-full rounded-r-xl ${route.colorScheme.buttonBg} text-white hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center font-bold text-sm sm:text-base relative transition-all duration-200`}
                              title={t('doublePriceTooltip')}
                            >
                              ×2
                            </button>
                          </div>
                        </div>
                        
                        <div className={`bg-white p-2 sm:p-3 rounded-lg border ${route.colorScheme.border200} mt-1 sm:mt-2`}>
                          <div className="flex items-center gap-2 sm:gap-3">
                            <input
                              type="checkbox"
                              id={`halbtax-price-${route.id}`}
                              checked={route.isHalbtaxPrice}
                              onChange={(e) => updateRoute(route.id, 'isHalbtaxPrice', e.target.checked)}
                              className={`w-4 h-4 sm:w-5 sm:h-5 ${route.colorScheme.accent} border-2 ${route.colorScheme.border300} rounded-md ${route.colorScheme.focusRing.split(' ')[0]} transition-all`}
                            />
                            <label htmlFor={`halbtax-price-${route.id}`} className={`text-xs sm:text-sm font-medium ${route.colorScheme.text} cursor-pointer flex-1`}>
                              <span className="flex items-center gap-2">
                                <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                                <span className="text-xs sm:text-sm">{t(priceAlreadyReduced)}</span>
                              </span>
                            </label>
                          </div>
                        </div>
                        {isDoubledPriceUnclear(route) && (
                          <div className="flex items-start gap-1 mt-1 sm:mt-2 p-2 bg-orange-100 rounded-lg border border-orange-200 text-xs text-orange-800">
                            <span className="shrink-0">⚠️</span>
                            <span>{t('doublePriceUnclear', { price: LOWEST_REDUCED_SINGLE_PRICE.toFixed(2) })}</span>
                          </div>
                        )}
                      </div>
                      
                      <div className={`text-xs ${route.colorScheme.accent} mt-1 sm:mt-2 flex items-center gap-1`}>
                        <span>ℹ️</span>
                        <span className="text-xs">{t('costPerTripHelp')}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleLookup(route.id)}
                        aria-expanded={lookupOpenIds.has(route.id)}
                        className={`mt-2 inline-flex items-center gap-1.5 self-start text-xs sm:text-sm font-medium underline underline-offset-2 decoration-dotted ${route.colorScheme.accent} hover:brightness-75 min-h-[32px]`}
                      >
                        <Search className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('lookupPrice')}
                        {lookupOpenIds.has(route.id) ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
                      </button>
                    </div>
                    <div className="relative h-full flex flex-col justify-between">
                      <label className={`flex items-center gap-2 text-xs sm:text-sm font-semibold ${route.colorScheme.text} mb-2 sm:mb-3`}>
                        <Link className="w-3 h-3 sm:w-4 sm:h-4" />
                        {t('duration')}
                      </label>
                      <div className="relative h-full flex flex-col justify-between">
                        {/* Value Display */}
                        <div className={`flex items-center justify-center mb-2 px-3 sm:px-4 py-3 border-2 ${route.colorScheme.border200} rounded-xl bg-white shadow-xs text-sm sm:text-base h-12`}>
                          <span className={`font-bold ${route.colorScheme.text}`}>
                            {formatMonths(route.durationMonths)}
                          </span>
                        </div>
                        
                        {/* Slider */}
                        <input
                          type="range"
                          min="1"
                          max="12"
                          value={route.durationMonths}
                          onChange={(e) => updateRoute(route.id, 'durationMonths', parseInt(e.target.value))}
                          className={`w-full h-2 rounded-lg appearance-none cursor-pointer slider-${route.colorScheme.buttonBg.split('-')[1]} bg-linear-to-r ${route.colorScheme.bg.replace('from-', 'from-').replace('to-', 'to-')} focus:outline-hidden focus:ring-2 ${route.colorScheme.focusRing.split(' ')[0]} transition-all`}
                          style={{
                            background: `linear-gradient(to right, rgb(${route.colorScheme.buttonBg.includes('green') ? '34, 197, 94' : 
                              route.colorScheme.buttonBg.includes('blue') ? '59, 130, 246' :
                              route.colorScheme.buttonBg.includes('purple') ? '168, 85, 247' :
                              route.colorScheme.buttonBg.includes('orange') ? '249, 115, 22' :
                              route.colorScheme.buttonBg.includes('pink') ? '236, 72, 153' : '20, 184, 166'}) 0%, rgb(${route.colorScheme.buttonBg.includes('green') ? '34, 197, 94' : 
                              route.colorScheme.buttonBg.includes('blue') ? '59, 130, 246' :
                              route.colorScheme.buttonBg.includes('purple') ? '168, 85, 247' :
                              route.colorScheme.buttonBg.includes('orange') ? '249, 115, 22' :
                              route.colorScheme.buttonBg.includes('pink') ? '236, 72, 153' : '20, 184, 166'}) ${(route.durationMonths - 1) / 11 * 100}%, #e5e7eb ${(route.durationMonths - 1) / 11 * 100}%, #e5e7eb 100%)`
                          }}
                        />
                        
                        {/* Month Labels */}
                        <div className="relative h-4 mt-1 text-xs text-slate-400 tabular" aria-hidden="true">
                          {[1, 3, 6, 9, 12].map((m) => (
                            <span
                              key={m}
                              className="absolute -translate-x-1/2"
                              style={{ left: `calc(10px + (100% - 20px) * ${(m - 1) / 11})` }}
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className={`text-xs ${route.colorScheme.accent} mt-1 sm:mt-2 flex items-center gap-1`}>
                        <span>ℹ️</span>
                        <span className="text-xs">{t('durationHelp')}</span>
                      </div>
                    </div>
                  </div>


                  {/* Optional: look up the price on sbb.ch (collapsed by default) */}
                  {lookupOpenIds.has(route.id) && (
                    <div className="mb-4 p-3 sm:p-4 rounded-xl bg-white/80 border border-slate-200">
                      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-3 sm:gap-4 items-end">
                        <div>
                          <label htmlFor={`from-${route.id}`} className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 mb-2">
                            <Train className="w-3 h-3 sm:w-4 sm:h-4" aria-hidden="true" />
                            {t('fromStation')}
                          </label>
                          <input
                            id={`from-${route.id}`}
                            type="text"
                            value={route.from || ''}
                            onChange={(e) => updateRoute(route.id, 'from', e.target.value)}
                            className={`w-full px-3 sm:px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 ${route.colorScheme.focusRing} bg-white transition-all text-sm sm:text-base`}
                            placeholder={t('placeholderFrom')}
                            autoComplete="off"
                          />
                        </div>
                        <div>
                          <label htmlFor={`to-${route.id}`} className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 mb-2">
                            <Train className="w-3 h-3 sm:w-4 sm:h-4" aria-hidden="true" />
                            {t('toStation')}
                          </label>
                          <input
                            id={`to-${route.id}`}
                            type="text"
                            value={route.to || ''}
                            onChange={(e) => updateRoute(route.id, 'to', e.target.value)}
                            className={`w-full px-3 sm:px-4 py-3 border border-slate-300 rounded-xl focus:ring-2 ${route.colorScheme.focusRing} bg-white transition-all text-sm sm:text-base`}
                            placeholder={t('placeholderTo')}
                            autoComplete="off"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCheckSBBPrices(route.from, route.to)}
                          disabled={!route.from?.trim() || !route.to?.trim()}
                          className={`w-full lg:w-auto justify-center px-4 py-3 rounded-xl flex items-center gap-2 text-sm font-semibold transition-all h-[50px] ${
                            route.from?.trim() && route.to?.trim()
                              ? 'bg-slate-900 text-white hover:bg-slate-700 shadow-xs'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                          title={t('checkSBBPricesTooltip')}
                        >
                          <Search className="w-4 h-4" aria-hidden="true" />
                          <span>{t('checkPrice')}</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-3 text-xs text-slate-500">{t('lookupPriceHelp')}</p>
                      <p className="mt-1 text-xs text-slate-500">{t('lookupPriceSaverHint')}</p>
                      <p className="mt-1 text-xs text-slate-500">{t(isChild ? 'lookupPriceChildHint' : 'lookupPriceHalbtaxHint', { option: t(priceAlreadyReduced) })}</p>
                    </div>
                  )}

                  {/* GA Night Checkbox - only show if eligible */}
                  {isGANightEligible(ageForPrices, isFirstClass) && (
                    <div className={`bg-white p-3 sm:p-4 rounded-lg border ${route.colorScheme.border200} mb-3 sm:mb-4`}>
                      <div className="flex items-center gap-2 sm:gap-3">
                        <input
                          type="checkbox"
                          id={`ganight-${route.id}`}
                          checked={route.isGANightEligible}
                          onChange={(e) => updateRoute(route.id, 'isGANightEligible', e.target.checked)}
                          className={`w-4 h-4 sm:w-5 sm:h-5 ${route.colorScheme.accent} border-2 ${route.colorScheme.border300} rounded-md ${route.colorScheme.focusRing.split(' ')[0]} transition-all`}
                        />
                        <label htmlFor={`ganight-${route.id}`} className={`text-xs sm:text-sm font-medium ${route.colorScheme.text} cursor-pointer flex-1`}>
                          <span className="flex items-center gap-2">
                            <Clock className="w-3 h-3 sm:w-4 sm:h-4" />
                            <span className="text-xs sm:text-sm">{t('ganightCheckbox')}</span>
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  <div className={`${route.colorScheme.summaryBg} p-3 rounded-lg border ${route.colorScheme.border200}`}>
                    <div className={`text-xs sm:text-sm font-semibold ${route.colorScheme.text}`}>
                      {t(route.durationMonths === 1 ? 'routeNamedCostOne' : 'routeNamedCost', {
                        name: getRouteLabel(route),
                        months: route.durationMonths.toString(),
                        cost: formatCurrency(calculateRouteTicketCosts(route, age))
                      })}
                      {route.isHalbtaxPrice && <span className="text-orange-700 ml-2 block sm:inline mt-1 sm:mt-0">✨ {t(isChild ? 'alreadyChildPrice' : 'alreadyHalbtaxPrice')}</span>}
                    </div>
                  </div>
                </div>
              ))}

              {/* Strecke hinzufügen Button */}
              <button
                onClick={addRoute}
                className="w-full p-3 sm:p-4 border-2 border-dashed border-slate-300 rounded-xl text-slate-600 hover:border-sbb-red hover:text-sbb-red hover:bg-sbb-tint flex items-center justify-center gap-2 sm:gap-3 transition-colors min-h-[48px] text-sm sm:text-base"
              >
                <div className="w-5 h-5 sm:w-6 sm:h-6 bg-sbb-red text-white rounded-full flex items-center justify-center">
                  <Plus className="w-3 h-3 sm:w-4 sm:h-4" />
                </div>
                <span className="font-semibold">{t('addRoute')}</span>
              </button>

              {/* Additional Travel Budget Section */}
              <div className="bg-white rounded-xl border border-slate-200">
                <button
                  onClick={() => setAdditionalBudgetExpanded(!additionalBudgetExpanded)}
                  className="w-full p-3 sm:p-4 flex items-center justify-between text-left hover:bg-blue-50/50 transition-all rounded-xl"
                >
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="w-5 h-5 sm:w-6 sm:h-6 bg-indigo-500 text-white rounded-full flex items-center justify-center">
                      <Banknote className="w-3 h-3 sm:w-4 sm:h-4" />
                    </div>
                    <div>
                      <span className="font-semibold text-indigo-900 text-sm sm:text-base">{t('additionalBudget')}</span>
                      <div className="text-xs text-indigo-700">{t('additionalBudgetHelp')}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {typeof additionalBudget === 'number' && additionalBudget > 0 && (
                      <span className="text-sm font-medium text-indigo-700 tabular whitespace-nowrap">
                        {formatCurrency(additionalBudget)}
                      </span>
                    )}
                    {additionalBudgetExpanded ? (
                      <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />
                    ) : (
                      <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600" />
                    )}
                  </div>
                </button>

                {additionalBudgetExpanded && (
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 border-t border-indigo-200/50 space-y-4">
                    {/* Budget Amount Input */}
                    <div className="relative h-full flex flex-col justify-between">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-indigo-800 mb-2 sm:mb-3">
                        <Banknote className="w-3 h-3 sm:w-4 sm:h-4" />
                        {t('additionalBudgetAmount')}
                      </label>
                      <div className="relative max-w-sm">
                        <span className="absolute left-3 sm:left-4 top-3 sm:top-4 text-indigo-600 font-bold text-base sm:text-lg">CHF</span>
                        <AmountInput
                          value={additionalBudget}
                          onChange={setAdditionalBudget}
                          className="w-full pl-12 sm:pl-16 pr-3 sm:pr-4 py-3 sm:py-4 border-2 border-indigo-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white shadow-xs text-base sm:text-lg font-semibold transition-all hover:border-indigo-400"
                          placeholder="0"
                        />
                      </div>
                    </div>

                    {/* Frequency Toggle */}
                    <div className="relative h-full flex flex-col justify-between">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-indigo-800 mb-2 sm:mb-3">
                        <Clock className="w-3 h-3 sm:w-4 sm:h-4" />
                        {t('frequencyToggle')}
                      </label>
                      <div className="flex rounded-lg border-2 border-indigo-300 overflow-hidden bg-white h-12 max-w-sm">
                        <button
                          onClick={() => setAdditionalBudgetFrequency('weekly')}
                          className={`flex-1 px-2 sm:px-3 py-3 text-xs sm:text-sm font-medium transition-all flex items-center justify-center ${
                            additionalBudgetFrequency === 'weekly'
                              ? 'bg-indigo-500 text-white'
                              : 'bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {t('weekly')}
                        </button>
                        <button
                          onClick={() => setAdditionalBudgetFrequency('monthly')}
                          className={`flex-1 px-2 sm:px-3 py-3 text-xs sm:text-sm font-medium transition-all border-l-2 border-indigo-300 flex items-center justify-center ${
                            additionalBudgetFrequency === 'monthly'
                              ? 'bg-indigo-500 text-white'
                              : 'bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {t('monthly')}
                        </button>
                        <button
                          onClick={() => setAdditionalBudgetFrequency('yearly')}
                          className={`flex-1 px-2 sm:px-3 py-3 text-xs sm:text-sm font-medium transition-all border-l-2 border-indigo-300 flex items-center justify-center ${
                            additionalBudgetFrequency === 'yearly'
                              ? 'bg-indigo-500 text-white'
                              : 'bg-white text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {t('yearly')}
                        </button>
                      </div>
                    </div>

                    {/* Halbtax Checkbox */}
                    <div className="bg-white/70 p-3 sm:p-4 rounded-lg border border-indigo-200">
                      <div className="flex items-center gap-2 sm:gap-3">
                        <input
                          type="checkbox"
                          id="additional-budget-halbtax"
                          checked={additionalBudgetIsHalbtax}
                          onChange={(e) => setAdditionalBudgetIsHalbtax(e.target.checked)}
                          className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 border-2 border-indigo-400 rounded-md focus:ring-indigo-500 transition-all"
                        />
                        <label htmlFor="additional-budget-halbtax" className="text-xs sm:text-sm font-medium text-indigo-800 cursor-pointer flex-1">
                          <span className="flex items-center gap-2">
                            <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                            <span className="text-xs sm:text-sm">{t(isChild ? 'alreadyChildPrices' : 'additionalBudgetAlreadyHalbtax')}</span>
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* GA Night Checkbox - only show if eligible */}
                    {isGANightEligible(ageForPrices, isFirstClass) && (
                      <div className="bg-white/70 p-3 sm:p-4 rounded-lg border border-indigo-200">
                        <div className="flex items-center gap-2 sm:gap-3">
                          <input
                            type="checkbox"
                            id="additional-budget-ganight"
                            checked={additionalBudgetIsGANight}
                            onChange={(e) => setAdditionalBudgetIsGANight(e.target.checked)}
                            className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 border-2 border-indigo-400 rounded-md focus:ring-indigo-500 transition-all"
                          />
                          <label htmlFor="additional-budget-ganight" className="text-xs sm:text-sm font-medium text-indigo-800 cursor-pointer flex-1">
                            <span className="flex items-center gap-2">
                              <Clock className="w-3 h-3 sm:w-4 sm:h-4" />
                              <span className="text-xs sm:text-sm">{t('additionalBudgetGANight')}</span>
                            </span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Gesamtkosten Anzeige */}
              <div className="bg-slate-900 text-white p-4 sm:p-5 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-5 h-5 sm:w-6 sm:h-6 bg-sbb-red text-white rounded-full flex items-center justify-center">
                    <Calculator className="w-3 h-3 sm:w-4 sm:h-4" />
                  </div>
                  <span className="font-bold text-white text-base sm:text-lg tabular">
                    {t('totalTravelCosts', { cost: formatCurrency(calculateYearlySpending(fareInputs)) })}
                  </span>
                </div>
                <div className="text-xs sm:text-sm text-amber-700">
                  {(reducedRoutesCount > 0 || isBudgetConverted) && (
                    <div className="flex items-start gap-1 mt-2 p-2 sm:p-3 bg-orange-100 rounded-lg border border-orange-200">
                      <span className="shrink-0">⚠️</span>
                      <div className="font-medium text-orange-800 text-xs sm:text-sm">
                        {reducedRoutesCount > 0 && (
                          <div>
                            {t(isChild ? 'routesWithChildPrice' : 'routesWithHalbtax', {
                              count: reducedRoutesCount,
                              routes: t(reducedRoutesCount === 1 ? 'routesWithHalbtaxOne' : 'routesWithHalbtaxMany')
                            })}
                          </div>
                        )}
                        {isBudgetConverted && <div>{t('budgetWithHalbtax')}</div>}
                        {/* Children pay the price they entered, so nothing is converted for them */}
                        {!isChild && <div>{t('halbtaxPricesConverted')}</div>}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : inputMode === 'direct' ? (
            <div className="bg-slate-50 p-4 sm:p-6 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <Banknote className="w-4 h-4 sm:w-5 sm:h-5 text-orange-600" />
                <label className="text-base sm:text-lg font-semibold text-orange-900">
                  {t('yearlyTravelCosts')}
                </label>
              </div>
              <div className="space-y-3 sm:space-y-4">
                <div className="relative max-w-full sm:max-w-sm">
                  <span className="absolute left-3 sm:left-4 top-3 sm:top-4 text-orange-600 font-bold text-base sm:text-lg">CHF</span>
                  <AmountInput
                    value={yearlySpendingDirect}
                    onChange={setYearlySpendingDirect}
                    className="w-full pl-12 sm:pl-16 pr-3 sm:pr-4 py-3 sm:py-4 border-2 border-orange-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:border-orange-500 bg-white shadow-xs text-base sm:text-lg font-semibold transition-all hover:border-orange-400"
                    placeholder={t('placeholderYearly')}
                  />
                </div>
                <div className="bg-white p-3 sm:p-4 rounded-xl border-2 border-orange-300 shadow-xs">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <input
                      type="checkbox"
                      id="direct-halbtax"
                      checked={directIsHalbtaxPrice}
                      onChange={(e) => setDirectIsHalbtaxPrice(e.target.checked)}
                      className="w-4 h-4 sm:w-5 sm:h-5 text-orange-600 border-2 border-orange-400 rounded-md focus:ring-orange-500 transition-all"
                    />
                    <label htmlFor="direct-halbtax" className="text-xs sm:text-sm font-medium text-orange-800 cursor-pointer flex-1">
                      <span className="flex items-center gap-2">
                        <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                        <span className="text-xs sm:text-sm">{t(priceAlreadyReduced)}</span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ) : inputMode === 'pdf' ? (
            <div className="bg-slate-50 p-4 sm:p-6 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 mb-3 sm:mb-4">
                <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600" />
                <label className="text-base sm:text-lg font-semibold text-purple-900">
                  {t('uploadPdfTitle')}
                </label>
              </div>
              
              {/* Instructions */}
              <div className="bg-purple-100 p-4 rounded-lg mb-4 border border-purple-200">
                <h4 className="font-semibold text-purple-800 mb-2">{t('pdfInstructions')}</h4>
                <div className="text-sm text-purple-700 space-y-1">
                  <div>
                    {/* The name of the site in the text is the link */}
                    {t('pdfStep1').split(/(\S+\.ch)/).map((part, index) => index === 1 ? (
                      <a
                        key={index}
                        href={t('pdfStep1Link')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-600 hover:text-purple-800 underline font-medium"
                      >
                        {part}
                      </a>
                    ) : part)}
                  </div>
                  <div>{t('pdfStep2')}</div>
                  <div>{t('pdfStep3')}</div>
                  <div>{t('pdfStep4')}</div>
                  <div>{t('pdfStep5')}</div>
                </div>
                <div className="mt-3">
                  <a
                    href={getSbbOrderHistoryLink(language)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-all duration-200 hover:scale-105 shadow-xs hover:shadow-md text-sm font-medium"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{t('pdfSbbLink')}</span>
                  </a>
                </div>
              </div>
              
              <div className="space-y-4">
                {/* File Upload */}
                <div className="relative">
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setPdfFile(file);
                        setPdfError(null); // Clear previous errors
                        await processPdfFile(file);
                      }
                    }}
                    className="hidden"
                    id="pdf-upload"
                  />
                  <label
                    htmlFor="pdf-upload"
                    className={`flex items-center justify-center gap-2 w-full p-4 border-2 border-dashed rounded-xl cursor-pointer transition-all ${
                      pdfFile 
                        ? 'border-purple-400 bg-purple-100 text-purple-800' 
                        : 'border-purple-300 bg-white text-purple-600 hover:border-purple-400 hover:bg-purple-50'
                    }`}
                  >
                    <Upload className="w-5 h-5" />
                    <span className="font-medium flex-1 text-center">
                      {pdfFile ? pdfFile.name : t('clickToUploadPdf')}
                    </span>
                  </label>
                  
                  {/* Delete button - only show when file is uploaded */}
                  {pdfFile && (
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        setPdfFile(null);
                        setPdfTotal(null);
                        setPdfError(null);
                        setPdfIsHalbtaxPrice(false);
                        // Reset file input
                        const fileInput = document.getElementById('pdf-upload') as HTMLInputElement;
                        if (fileInput) fileInput.value = '';
                      }}
                      className="absolute right-2 top-1/2 transform -translate-y-1/2 text-purple-600 hover:text-purple-800 p-1 rounded-lg hover:bg-purple-200 transition-all transform hover:scale-110 min-h-[28px] min-w-[28px] flex items-center justify-center"
                      title={t('pdfClear')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Processing Status */}
                {pdfProcessing && (
                  <div className="flex items-center gap-2 text-purple-600">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-purple-600"></div>
                    <span className="text-sm">{t('pdfProcessing')}</span>
                  </div>
                )}

                {/* Error Message */}
                {pdfError && (
                  <div className="bg-red-100 border border-red-400 text-red-700 p-3 rounded-lg">
                    <div className="text-sm font-medium">
                      ❌ {t('pdfError', { error: t(pdfError) })}
                    </div>
                    <div className="text-xs mt-1">
                      {t('pdfErrorHelp')}
                    </div>
                  </div>
                )}

                {/* Extracted Total */}
                {pdfTotal !== null && !pdfError && (
                  <div className="bg-purple-100 p-3 rounded-lg">
                    <div className="text-sm text-purple-700 font-medium">
                      ✅ {t('pdfExtractedTotal')} <span className="text-lg font-bold">{formatCurrency(pdfTotal)}</span>
                    </div>
                  </div>
                )}

                {/* Halbtax Checkbox */}
                <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <input
                      type="checkbox"
                      id="pdf-halbtax"
                      checked={pdfIsHalbtaxPrice}
                      onChange={(e) => setPdfIsHalbtaxPrice(e.target.checked)}
                      className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red border-slate-300 rounded-sm focus:ring-sbb-red transition-all"
                    />
                    <label htmlFor="pdf-halbtax" className="text-xs sm:text-sm font-medium text-slate-800 cursor-pointer flex-1">
                      <span className="flex items-center gap-2">
                        <CreditCard className="w-3 h-3 sm:w-4 sm:h-4" />
                        <span className="text-xs sm:text-sm">{t(isChild ? 'alreadyChildPrices' : 'pdfAlreadyHalbtax')}</span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Ergebnisse */}
        {results && (
          <div data-results-section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-4 sm:space-y-6">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 sm:w-5 sm:h-5 text-sbb-red" aria-hidden="true" />
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 leading-tight">
                  {t('costComparison', { cost: formatCurrency(results.yearlySpendingFull) })}
                </h2>
              </div>
              
              {/* Halbtax PLUS Reload Toggle */}
              {results.halbtaxPlusOptions.length > 0 && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 bg-slate-50 px-3 sm:px-4 py-2 rounded-lg border border-slate-200 w-full lg:w-auto">
                  <span className="text-xs sm:text-sm font-medium text-gray-700">{t('halbtaxPlusReload')}</span>
                  <button
                    onClick={() => setAllowHalbtaxPlusReload(!allowHalbtaxPlusReload)}
                    className={`flex items-center gap-2 px-3 py-1 rounded-md text-xs sm:text-sm font-medium transition-all min-h-[36px] ${
                      allowHalbtaxPlusReload 
                        ? 'bg-sbb-red text-white border border-sbb-red' 
                        : 'bg-white text-slate-600 border border-slate-300'
                    }`}
                  >
                    {allowHalbtaxPlusReload ? <ToggleRight className="w-3 h-3 sm:w-4 sm:h-4" /> : <ToggleLeft className="w-3 h-3 sm:w-4 sm:h-4" />}
                    {allowHalbtaxPlusReload ? t('enabled') : t('disabled')}
                  </button>
                </div>
              )}
            </div>

            {/* Best option hero */}
            <div className="relative overflow-hidden rounded-2xl bg-slate-900 text-white p-5 sm:p-7">
              <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-sbb-red/30 blur-2xl" aria-hidden="true"></div>
              <div className="relative flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300 mb-2">
                    <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    {bestOptionBadge}
                  </div>
                  <div className="text-xl sm:text-3xl font-bold leading-tight wrap-break-word">{results.bestOption.name}</div>
                </div>
                <div className="sm:text-right shrink-0">
                  <div className="text-3xl sm:text-5xl font-extrabold tabular tracking-tight">{formatEstimate(results.bestOption.total, isBestEstimated)}</div>
                  {savings > 0 && (
                    <div className="mt-1 text-sm font-medium text-emerald-300 tabular">
                      {getEstimateSign(isBestEstimated)}−{formatCurrency(savings)} · −{Math.round(calculateSavingsPercent(results))}%
                    </div>
                  )}
                </div>
              </div>
              {/* Nothing here knows if a route lies within a fare network, so everyone with a Streckenabo has to see this */}
              {results.bestOption.type === 'streckenabo' && (
                <div className="relative mt-4 space-y-2 text-xs sm:text-sm text-slate-300">
                  {isBestEstimated && <p>{t('streckenaboTotalEstimate')}</p>}
                  <p>{t('streckenaboNetworkNote')}</p>
                </div>
              )}
            </div>

            {/* Slim support strip directly under the savings hero */}
            {savings > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200">
                <span className="text-xs sm:text-sm text-slate-700 text-center sm:text-left">{t('supportStrip')}</span>
                <a
                  href={creatorLinks.kofi}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs sm:text-sm rounded-full whitespace-nowrap transition-colors"
                  data-umami-event="support-click"
                  data-umami-event-platform="kofi"
                  data-umami-event-placement="hero"
                >
                  <Coffee className="w-4 h-4" />
                  <span>{t('buyMeACoffee')}</span>
                </a>
              </div>
            )}

            {/* Alle Optionen anzeigen */}
            <div className="space-y-3 sm:space-y-4">
              {results.options.map((option, index) => {
                const isBest = option === results.bestOption;
                const isEstimate = option.type === 'streckenabo' && option.isEstimate;
                const cardId = `option-${index}`;
                const isExpanded = expandedCards.has(cardId);
                
                const maxTotal = Math.max(...results.options.map((o: any) => o.total), 1);
                const barWidth = Math.max(3, (option.total / maxTotal) * 100);

                return (
                  <div 
                    key={index}
                    className={`rounded-xl border transition-all duration-200 ${
                      isBest ? 'border-emerald-300 bg-emerald-50/60 ring-1 ring-emerald-200' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      className="w-full text-left p-3 sm:p-4 hover:bg-slate-900/3 rounded-xl transition-colors"
                      onClick={() => toggleCardExpansion(cardId)}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <h3 className="font-semibold text-slate-900 text-sm sm:text-base flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>{option.name}</span>
                            {isBest && <span className="text-[11px] leading-5 sm:leading-6 uppercase tracking-wide bg-emerald-600 text-white px-2 py-0.5 rounded-full whitespace-nowrap">{t('bestOption')}</span>}
                            {isEstimate && <span className="text-xs px-2 py-1 rounded-full bg-orange-100 text-orange-700 whitespace-nowrap">{t('estimate')}</span>}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          <div className="text-base sm:text-lg font-bold text-slate-900 tabular">
                            {formatEstimate(option.total, isEstimate)}
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400" aria-hidden="true" />
                          )}
                        </div>
                      </div>
                      <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${getOptionBarColor(option.total, results.bestOption.total)}`}
                          style={{ width: `${barWidth}%` }}
                        ></div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-3 sm:px-4 pb-3 sm:pb-4 border-t border-gray-200/50">
                        <div className="pt-2 sm:pt-3 text-xs sm:text-sm space-y-1 sm:space-y-2">
                          {/* Purchase Link */}
                          {getPurchaseLink(option.type, results) && (
                            <div className="mb-3 pb-2 border-b border-gray-200/50">
                              <a
                                href={getPurchaseLink(option.type, results)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-all duration-200 hover:scale-105 shadow-xs hover:shadow-md text-xs sm:text-sm font-medium"
                              >
                                <ExternalLink className="w-3 h-3 sm:w-4 sm:h-4" />
                                <span>{t(option.type !== 'streckenabo' ? 'purchaseSubscription' : option.passes.length === 1 ? 'purchaseRoutePass' : 'purchaseRoutePasses')}</span>
                              </a>
                            </div>
                          )}
                          
                          {option.type === 'none' && (
                            <>
                              <div>{t(isChild ? 'childTicketPrices' : 'fullTicketPrices', { cost: formatCurrency(results.yearlySpendingFull) })}</div>
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                            </>
                          )}
                          
                          {option.type === 'halbtax' && isHalbtaxAvailable(ageForPrices) && (
                            <>
                              <div>{t('halbtaxLabel')} {formatCurrency(getFreeHalbtax ? 0 : getHalbtaxPrice(ageForPrices, !hasExistingHalbtax))}</div>
                              <div>{t('ticketsDiscount', { cost: formatCurrency(results.halbtaxTicketCosts) })}</div>
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                            </>
                          )}
                          
                          {option.type === 'halbtaxplus' && (
                            <>
                              <div>{t('halbtaxPlus', { credit: option.credit })}: {formatCurrency(option.details.cost)}</div>
                              {isHalbtaxAvailable(ageForPrices) && <div>{t('halbtaxLabel')} {formatCurrency(getFreeHalbtax ? 0 : getHalbtaxPrice(ageForPrices, !hasExistingHalbtax))}</div>}
                              <div>{t('creditCovered', { cost: formatCurrency(option.details.coveredByCredit) })}</div>
                              
                              {option.details.refundAmount > 0 && (
                                <>
                                  <div className="text-green-600 font-medium">✓ {t('unusedCreditRefund', { cost: formatCurrency(option.details.refundAmount) })}</div>
                                  <div className="text-gray-600 text-sm">{t('effectivePackageCost', { cost: formatCurrency(option.details.effectiveCost) })}</div>
                                </>
                              )}
                              
                              {option.details.reloadCount > 0 && allowHalbtaxPlusReload && option.details.reloadCost > 0 && (
                                <>
                                  <div className="text-orange-600 font-medium">{t('reloads')}</div>
                                  {renderReloads(option.details, option.details.cost)}
                                </>
                              )}
                              
                              {option.details.halbtaxTicketsAfterCredit > 0 && !allowHalbtaxPlusReload && (
                                <>
                                  {!isChild && <div className="text-blue-600 font-medium">{t('halbtaxTicketsAfterCredit')}</div>}
                                  <div>{t(isChild ? 'childTicketPrices' : 'halbtaxTicketsAfterCreditCost', { cost: formatCurrency(option.details.halbtaxTicketsAfterCredit) })}</div>
                                </>
                              )}
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                            </>
                          )}
                          
                          {option.type === 'ga' && (
                            <>
                              {results.gaType === 'annual' ? (
                                <>
                                  <div>{t('ga')} ({isFirstClass ? t('firstClass') : t('secondClass')}): {formatCurrency(getGAPrice(age, isFirstClass))}</div>
                                  <div className="text-blue-600 font-medium">{t('annualSubscription')}</div>
                                </>
                              ) : results.gaMonthsUsed !== undefined && (
                                <>
                                  {results.gaRefund ? (
                                    <>
                                      <div>{t('ga')} ({isFirstClass ? t('firstClass') : t('secondClass')}), {t('gaCancelledPaid')}: {formatExactCurrency(results.gaRefund.paid)}</div>
                                      <div className="text-green-600 font-medium">
                                        ✓ {t('gaCancelledPayout', {
                                          months: results.gaMonthsUsed,
                                          payout: formatExactCurrency(results.gaRefund.payout),
                                          refund: formatExactCurrency(results.gaRefund.refund),
                                          fee: formatExactCurrency(results.gaRefund.fee)
                                        })}
                                      </div>
                                      <div>{t('gaCancelledCost', { cost: formatExactCurrency(results.gaRefund.paid - results.gaRefund.payout) })}</div>
                                    </>
                                  ) : results.gaPricePerMonth !== undefined && (
                                    <div>{t(results.gaType === 'oneMonth' ? 'gaOneMonth' : 'ga')} ({isFirstClass ? t('firstClass') : t('secondClass')}): {formatCurrency(results.gaPricePerMonth)} × {formatMonths(results.gaMonthsUsed)}</div>
                                  )}
                                  {results.gaHalbtaxPrice !== undefined && <div>{t('halbtaxLabel')} {formatCurrency(results.gaHalbtaxPrice)}</div>}
                                  {results.gaTicketCosts > 0 && (
                                    <div>
                                      {t(isChild ? 'gaLaterChildTickets' : results.gaHalbtaxPrice === undefined ? 'gaLaterTickets' : 'gaLaterHalbtaxTickets', { cost: formatCurrency(results.gaTicketCosts) })}
                                    </div>
                                  )}
                                  {results.gaType === 'oneMonth' && <div className="text-gray-600 text-xs">{t('gaOneMonthInfo')}</div>}
                                  {results.gaType === 'monthlyPayment' && (
                                    <>
                                      <div className="text-green-600 font-medium">✓ {t('gaMonthlyPricing', { months: results.gaMonthsUsed })}</div>
                                      <div className="text-gray-600 text-xs">{t('gaMonthlyPaymentInfo', { months: MIN_MONTHS_OF_GA })}</div>
                                    </>
                                  )}
                                  {results.gaType === 'cancelled' ? (
                                    <div className="text-gray-600 text-xs">{t('gaCancelledInfo', { percent: cancelledGA.percentPerMonth, months: MIN_MONTHS_OF_GA })}</div>
                                  ) : (
                                    <div className="text-gray-600 text-xs">{t('annualPriceWouldBe', { cost: formatCurrency(getGAPrice(age, isFirstClass)) })}</div>
                                  )}
                                  {routes.length > 1 && <div className="text-gray-600 text-xs">{t('gaRoutesStartTogether')}</div>}
                                  {results.gaTicketCosts > 0 && hasYearlyBudget && <div className="text-gray-600 text-xs">{t('gaBudgetSpread')}</div>}
                                </>
                              )}
                              <div>{t('unlimitedTravel')}</div>
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                            </>
                          )}
                          
                          {option.type === 'ganight' && (
                            <>
                              <div>{t('ganight')} ({t('secondClass')}): {formatCurrency(getGANightPrice())}</div>
                              <div className="text-purple-600 font-medium">{t('ganightDescription')}</div>
                              
                              {option.gaNightDetails.complementary === 'halbtax' && (
                                <>
                                  <div className="mt-2 pt-2 border-t border-gray-200/50">
                                    <div className="text-blue-600 font-medium">{t('ganightPlusHalbtax')}</div>
                                    <div>{t('halbtaxLabel')} {formatCurrency(option.gaNightDetails.halbtaxPrice)}</div>
                                    <div>{t('ganightNonCoveredHalbtax', { cost: formatCurrency(option.gaNightDetails.nonCoveredCosts) })}</div>
                                  </div>
                                </>
                              )}
                              
                              {option.gaNightDetails.complementary === 'halbtaxplus' && (
                                <>
                                  <div className="mt-2 pt-2 border-t border-gray-200/50">
                                    <div className="text-blue-600 font-medium">{t(isChild ? 'ganightPlusHalbtaxPlusOnly' : 'ganightPlusHalbtaxPlus')}</div>
                                    {!isChild && <div>{t('halbtaxLabel')} {formatCurrency(option.gaNightDetails.halbtaxPrice)}</div>}
                                    <div>{t('halbtaxPlus', { credit: option.gaNightDetails.credit })}: {formatCurrency(option.gaNightDetails.halbtaxPlusCost)}</div>
                                    <div>{t('creditCovered', { cost: formatCurrency(option.gaNightDetails.coveredByCredit) })}</div>
                                    
                                    {option.gaNightDetails.reloadCount > 0 && allowHalbtaxPlusReload && (
                                      <>
                                        <div className="text-orange-600 font-medium mt-1">{t('reloads')}</div>
                                        {renderReloads(option.gaNightDetails, option.gaNightDetails.halbtaxPlusCost)}
                                      </>
                                    )}
                                    
                                    {option.gaNightDetails.remainingCosts > 0 && !allowHalbtaxPlusReload && (
                                      <div className="text-gray-600 mt-1">{t(isChild ? 'childTicketPrices' : 'halbtaxTicketsAfterCreditCost', { cost: formatCurrency(option.gaNightDetails.remainingCosts) })}</div>
                                    )}
                                  </div>
                                </>
                              )}
                              
                              {option.gaNightDetails.complementary === null && option.gaNightDetails.nonCoveredCosts > 0 && (
                                <>
                                  <div className="mt-2 pt-2 border-t border-gray-200/50">
                                    <div className="text-gray-600 font-medium">{t(isChild ? 'ganightPlusChildTickets' : 'ganightPlusTickets')}</div>
                                    <div>{t('ganightNonCovered', { cost: formatCurrency(option.gaNightDetails.nonCoveredCosts) })}</div>
                                  </div>
                                </>
                              )}
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                            </>
                          )}

                          {option.type === 'streckenabo' && (
                            <>
                              {option.passes.map(pass => {
                                const formatPassPrice = (amount: number): string => formatEstimate(amount, !pass.isTariffPrice);
                                const months = Number(pass.route.durationMonths);
                                return (
                                  <div key={pass.route.id}>
                                    <div className="text-purple-700 font-medium">{getRouteLabel(pass.route)}</div>
                                    {pass.isAnnualPass ? (
                                      <div>{t('annualSubscription')}: {formatPassPrice(pass.price)}</div>
                                    ) : (
                                      <div>{t('monthlyPass', { cost: formatPassPrice(pass.monthlyCost) })}{months !== 1 && ` × ${formatMonths(months)} = ${formatPassPrice(pass.price)}`}</div>
                                    )}
                                    {pass.shorterDistancePrice !== undefined && (
                                      <div className="text-gray-600 text-xs">
                                        {t(pass.route.isGenevaAirport ? 'streckenaboTwoPricesAirport' : 'streckenaboTwoPrices', { lower: formatCurrency(pass.shorterDistancePrice), higher: formatCurrency(pass.price) })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {option.restCosts > 0 && (
                                <div className="pt-1 sm:pt-2 border-t border-gray-200/50">
                                  {t('streckenaboOtherTravel', { option: getRestName(option.rest, results), cost: formatCurrency(option.restCosts) })}
                                </div>
                              )}
                              {hasHundePass && <div>{t('hundePassCost')}: {formatCurrency(dogPrices.annualPass)}</div>}
                              {hasVeloPass && <div>{t('veloPassCost')}: {formatCurrency(bikePrices.annualPass)}</div>}
                              {isEstimate && <div className="text-gray-600 text-xs">{t('streckenaboTotalEstimate')}</div>}
                              <div className="text-gray-600 text-xs">{t('streckenaboModularPass')}</div>
                            </>
                          )}

                          {option.total !== results.bestOption.total && (
                            <div className="text-orange-600 font-medium pt-1 sm:pt-2 border-t border-gray-200/50 text-xs sm:text-sm">
                              {getEstimateSign(isEstimate || isBestEstimated)}{t('moreExpensive', { cost: formatCurrency(option.total - results.bestOption.total) })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              
              {/* Streckenabo cards */}
              {results.streckenabos.filter(s => s.isInValidRange).length > 0 && results.streckenabos.filter(s => s.isInValidRange).map((streckenabo, index) => {
                const statusInfo = streckenabo.isWorthwhile
                  ? { badge: t('worthwhile'), badgeColor: 'bg-green-100 text-green-700', cardColor: 'border-slate-200 bg-white' }
                  : { badge: t('notWorthwhile'), badgeColor: 'bg-orange-100 text-orange-700', cardColor: 'border-slate-200 bg-white' };
                
                const cardId = `streckenabo-${index}`;
                const isExpanded = expandedCards.has(cardId);
                const formatPassPrice = (amount: number): string => formatEstimate(amount, !streckenabo.isTariffPrice);
                
                return (
                  <div 
                    key={`streckenabo-${index}`}
                    className={`rounded-xl border ${statusInfo.cardColor} transition-all duration-200`}
                  >
                    <div 
                      className="p-3 sm:p-4 cursor-pointer hover:bg-black/5 transition-colors"
                      onClick={() => toggleCardExpansion(cardId)}
                    >
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-0">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <h3 className="font-semibold flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-2 text-sm sm:text-base">
                            <span className="flex items-center gap-1">
                              🚂 <span className="truncate">{t('streckenabo')} - {getRouteLabel(streckenabo.route)}{streckenabo.route.durationMonths !== 12 ? ` (${formatMonths(streckenabo.route.durationMonths)})` : ''}</span>
                            </span>
                            <div className={`text-xs px-2 py-1 rounded-full ${statusInfo.badgeColor} whitespace-nowrap`}>
                              {t(streckenabo.isTariffPrice ? 'tariffPrice' : 'estimate')}
                            </div>
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 self-end sm:self-auto">
                          <div className="text-base sm:text-lg font-bold text-purple-700">
                            {formatPassPrice(streckenabo.price)}
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 sm:w-5 sm:h-5 text-purple-500" />
                          ) : (
                            <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 text-purple-500" />
                          )}
                        </div>
                      </div>
                      
                      <div className={`text-xs mt-2 sm:mt-3 px-2 py-1 rounded-sm ${statusInfo.badgeColor} inline-block`}>
                        {statusInfo.badge}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-3 sm:px-4 pb-3 sm:pb-4 border-t border-gray-200/50">
                        <div className="pt-2 sm:pt-3 text-xs sm:text-sm space-y-1 sm:space-y-2">
                          {/* Purchase Link */}
                          {purchaseLinks.streckenabo && (
                            <div className="mb-3 pb-2 border-b border-gray-200/50">
                              <a
                                href={purchaseLinks.streckenabo}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 bg-purple-500 hover:bg-purple-600 text-white rounded-lg transition-all duration-200 hover:scale-105 shadow-xs hover:shadow-md text-xs sm:text-sm font-medium"
                              >
                                <ExternalLink className="w-3 h-3 sm:w-4 sm:h-4" />
                                <span>{t('purchaseRoutePass')}</span>
                              </a>
                            </div>
                          )}
                          
                          <div className="text-green-600 font-medium">✓ {t(streckenabo.route.durationMonths === 1 ? 'streckenaboForMonthsOne' : 'streckenaboForMonths', { months: streckenabo.route.durationMonths, cost: formatPassPrice(streckenabo.price) })}</div>
                          {streckenabo.isAnnualPass && streckenabo.route.durationMonths < 12 ? (
                            <div className="text-blue-600 font-medium">{t('annualSubscription')}</div>
                          ) : (
                            <>
                              <div>{t(streckenabo.isAnnualPass ? 'annualPassPerMonth' : 'monthlyPass', { cost: formatPassPrice(streckenabo.monthlyCost) })}</div>
                              <div className="text-gray-600 text-xs">{t(streckenabo.isAnnualPass ? 'annualPrice' : 'annualPriceWouldBe', { cost: formatPassPrice(streckenabo.annualPrice) })}</div>
                            </>
                          )}
                          {!streckenabo.isWorthwhile && (
                            <div className="text-orange-600 font-medium">
                              {streckenabo.isBestForRoute
                                ? t('streckenaboBestForRouteOnly', {
                                  option: results.bestOption.name,
                                  cost: formatEstimate(results.bestOption.total, isBestEstimated)
                                })
                                : t('streckenaboAlternative', {
                                  option: getBasicOptionName(streckenabo.alternatives.bestOption, streckenabo.alternatives),
                                  cost: formatCurrency(streckenabo.alternatives.bestOption.total)
                                })}
                            </div>
                          )}
                          <div className="pt-1 sm:pt-2 border-t border-gray-200/50">
                            <div className="font-medium text-purple-700 mb-1 text-xs sm:text-sm">{t('streckenabosInfo')}</div>
                            {streckenabo.shorterDistancePrice !== undefined && (
                              <div className="text-gray-600 text-xs sm:text-sm mb-1">
                                {t(streckenabo.route.isGenevaAirport ? 'streckenaboTwoPricesAirport' : 'streckenaboTwoPrices', { lower: formatCurrency(streckenabo.shorterDistancePrice), higher: formatCurrency(streckenabo.price) })}
                              </div>
                            )}
                            <div className="text-gray-600 text-xs sm:text-sm">{t(streckenabo.isTariffPrice ? 'streckenaboTariffExplanation' : 'streckenaboEstimateExplanation')}</div>
                            {streckenabo.route.isGenevaAirport ? (
                              <div className="text-gray-600 text-xs sm:text-sm mt-1">{t('streckenaboGenevaAirport')}</div>
                            ) : streckenabo.isTariffPrice && (
                              <div className="text-gray-600 text-xs sm:text-sm mt-1">{t('streckenaboAirports', { lookup: t('lookupPrice') })}</div>
                            )}
                            <div className="text-gray-600 text-xs sm:text-sm mt-1">{t('streckenaboModularPass')}</div>
                            <div className="text-gray-500 italic text-xs mt-1">{t('streckenabosRange', { min: streckenabo.validRange.min.toFixed(2), max: streckenabo.validRange.max.toFixed(2) })}</div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              
            </div>

            {/* Halbtax Plus Erklärung wenn relevant */}
            {results.halbtaxPlusOptions.some(opt => opt.reloadCount > 0) && (
              <div className="p-3 sm:p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-start gap-2 sm:gap-3">
                  <div className="p-1.5 sm:p-2 bg-orange-100 rounded-lg shrink-0 mt-0.5">
                    🔄
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-orange-900 mb-2 flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-2 text-sm sm:text-base">
                      <span>{t('halbtaxPlusInfo')}</span>
                      <div className="px-2 py-0.5 bg-orange-200 rounded-full text-xs text-orange-800 whitespace-nowrap">{t('autoReload')}</div>
                    </div>
                    <div className="text-xs sm:text-sm text-orange-800 leading-relaxed sm:leading-5">
                      {t('halbtaxPlusExplanation')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Zusätzliche Insights - Collapsible */}
            <div className="bg-slate-50 p-4 sm:p-6 rounded-xl border border-slate-200">
              <button 
                onClick={() => setIsAdditionalInfoExpanded(!isAdditionalInfoExpanded)}
                className="w-full flex items-center justify-between gap-2 mb-3 sm:mb-4 hover:bg-blue-100/50 -m-2 p-2 rounded-lg transition-colors"
              >
                <div className="flex items-center gap-2">
                  <div className="p-1.5 sm:p-2 bg-blue-100 rounded-lg">
                    💡
                  </div>
                  <h3 className="font-semibold text-blue-900 text-base sm:text-lg">{t('additionalInfo')}</h3>
                </div>
                {isAdditionalInfoExpanded ? (
                  <ChevronUp className="w-5 h-5 text-blue-600" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-blue-600" />
                )}
              </button>
              
              {breakEven && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                <div className="bg-white/70 backdrop-blur-xs p-3 sm:p-4 rounded-lg border border-blue-100">
                  <div className="flex items-center gap-2 mb-3 sm:mb-4">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <div className="font-semibold text-gray-800 text-sm sm:text-base">{t('breakEvenPoints')}</div>
                  </div>
                  <div className="space-y-3 sm:space-y-4 text-xs sm:text-sm">
                    {/* Halbtax Break-even */}
                    {breakEven.halbtaxVsTickets && (
                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-600 font-medium text-xs sm:text-sm">{t('halbtaxLabel')}</span>
                          <span className="font-semibold text-gray-800 text-xs sm:text-sm">{formatCurrency(breakEven.halbtaxVsTickets.cost)}</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-1.5 sm:h-2">
                          <div 
                            className="bg-linear-to-r from-blue-500 to-green-500 h-1.5 sm:h-2 rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(100, breakEven.halbtaxVsTickets.percentReached)}%`
                            }}
                          ></div>
                        </div>
                        <div className="text-xs text-gray-500">
                          {t('yourCostsLabel')} {formatCurrency(breakEven.currentCosts)} ({Math.round(breakEven.halbtaxVsTickets.percentReached)}%)
                        </div>
                      </div>
                    )}
                    
                    {/* GA Break-even */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-gray-600 font-medium text-xs sm:text-sm pr-2">
                          {results.gaType !== 'annual' ? `${results.options.find(option => option.type === 'ga')?.name}:` : t('gaLabel')}
                        </span>
                        <span className="font-semibold text-gray-800 text-xs sm:text-sm whitespace-nowrap">{formatCurrency(breakEven.gaVsTickets.cost)}</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-1.5 sm:h-2">
                        <div 
                          className="bg-linear-to-r from-purple-500 to-pink-500 h-1.5 sm:h-2 rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, breakEven.gaVsTickets.percentReached)}%`
                          }}
                        ></div>
                      </div>
                      <div className="text-xs text-gray-500">
                        {t('yourCostsLabel')} {formatCurrency(breakEven.currentCosts)} ({Math.round(breakEven.gaVsTickets.percentReached)}%)
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Actual Break-even Calculation */}
                <div className="bg-white/70 backdrop-blur-xs p-3 sm:p-4 rounded-lg border border-blue-100">
                  <div className="flex items-center gap-2 mb-3 sm:mb-4">
                    <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                    <div className="font-semibold text-gray-800 text-sm sm:text-base">{t('actualBreakEvenPoints')}</div>
                  </div>
                  <div className="space-y-3 sm:space-y-4 text-xs sm:text-sm">
                    <div className="space-y-4">
                      {/* Actual Halbtax Break-even */}
                      {breakEven.halbtaxBest && (
                        <div className="bg-linear-to-r from-blue-50 to-cyan-50 p-3 sm:p-4 rounded-xl border border-blue-200">
                          <div className="flex items-center gap-2 mb-2">
                            <div className="w-3 h-3 bg-blue-500 rounded-full animate-pulse"></div>
                            <div className="font-semibold text-blue-900 text-sm">{t('actualHalbtaxBreakEven')}</div>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="text-2xl sm:text-3xl font-bold text-blue-700">
                              {formatCurrency(breakEven.halbtaxBest.cost)}
                            </div>
                            <div className="text-xs sm:text-sm text-blue-600 font-medium">
                              {t('annualTravelCost')}
                            </div>
                          </div>
                          <div className="mt-2 text-xs text-blue-600">
                            💡 {t('halbtaxBestChoice')}
                          </div>
                        </div>
                      )}
                      
                      {/* Actual GA Break-even */}
                      {breakEven.gaBest && (
                        <div className="bg-linear-to-r from-purple-50 to-pink-50 p-3 sm:p-4 rounded-xl border border-purple-200 relative overflow-hidden">
                          {/* Animated background pattern */}
                          <div className="absolute inset-0 opacity-10">
                            <div className="absolute top-2 left-2 w-4 h-4 bg-purple-400 rounded-full animate-bounce"></div>
                            <div className="absolute top-4 right-4 w-2 h-2 bg-pink-400 rounded-full animate-bounce" style={{animationDelay: '0.2s'}}></div>
                            <div className="absolute bottom-3 left-1/3 w-3 h-3 bg-purple-300 rounded-full animate-bounce" style={{animationDelay: '0.4s'}}></div>
                          </div>
                          
                          <div className="relative z-10">
                            <div className="flex items-center gap-2 mb-2">
                              <div className="w-3 h-3 bg-linear-to-r from-purple-500 to-pink-500 rounded-full animate-pulse"></div>
                              <div className="font-semibold text-purple-900 text-sm">{t('actualGABreakEven')}</div>
                              <div className="ml-auto">
                                <div className="px-2 py-1 bg-linear-to-r from-purple-100 to-pink-100 rounded-full text-xs font-medium text-purple-700 border border-purple-200">
                                  🚄 {t('unlimitedTravelBadge')}
                                </div>
                              </div>
                            </div>
                            
                            <div className="flex items-center justify-between mb-3">
                              <div className="text-2xl sm:text-3xl font-bold text-transparent bg-clip-text bg-linear-to-r from-purple-600 to-pink-600">
                                {formatCurrency(breakEven.gaBest.cost)}
                              </div>
                              <div className="text-xs sm:text-sm text-purple-600 font-medium">
                                {t('annualTravelCost')}
                              </div>
                            </div>
                            
                            {/* Progress bar showing how far current costs are */}
                            <div className="space-y-2">
                              <div className="flex justify-between text-xs text-purple-600">
                                <span>{t('yourCurrentCosts')}</span>
                                <span>{t('gaBreakeven')}</span>
                              </div>
                              <div className="w-full bg-purple-100 rounded-full h-2">
                                <div 
                                  className="bg-linear-to-r from-purple-500 to-pink-500 h-2 rounded-full transition-all duration-1000"
                                  style={{
                                    width: `${Math.min(100, breakEven.gaBest.percentReached)}%`
                                  }}
                                ></div>
                              </div>
                              <div className="text-center text-xs text-purple-600">
                                {Math.round(breakEven.gaBest.percentReached)}% {t('percentageOfWayThere')}
                                {breakEven.isGABest && (
                                  <span className="ml-2 text-green-600 font-bold">🎉 {t('gaIsOptimal')}</span>
                                )}
                              </div>
                            </div>
                            
                          </div>
                        </div>
                      )}
                      
                      {!breakEven.halbtaxBest && !breakEven.gaBest && (
                        <div className="text-center p-6 bg-linear-to-r from-gray-50 to-slate-50 rounded-xl border border-gray-200">
                          <div className="text-4xl mb-2">🤔</div>
                          <div className="text-gray-500 text-xs sm:text-sm italic">
                            {t('noBreakEvenPoints')}
                          </div>
                          <div className="text-xs text-gray-400 mt-1">
                            {t('noBreakEvenPointsHelp')}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-white/70 backdrop-blur-xs p-3 sm:p-4 rounded-lg border border-blue-100">
                  <div className="flex items-center gap-2 mb-3 sm:mb-4">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                    <div className="font-semibold text-gray-800 text-sm sm:text-base">{t('yourCosts')}</div>
                  </div>
                  <div className="space-y-3 sm:space-y-4">
                    {/* Savings Visualization */}
                    <div className="relative h-full flex flex-col justify-between">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-xs sm:text-sm text-gray-600">{t('withoutSubscription')}</span>
                        <span className="font-medium text-gray-800 text-xs sm:text-sm">{formatCurrency(results.noAboTotal)}</span>
                      </div>
                      <div className="flex justify-between items-center mb-3">
                        <span className="text-xs sm:text-sm text-gray-600 pr-2">{t('bestOptionLabel', { option: results.bestOption.name })}</span>
                        <span className="font-medium text-emerald-700 text-xs sm:text-sm whitespace-nowrap">{formatEstimate(results.bestOption.total, isBestEstimated)}</span>
                      </div>
                      
                      {/* Visual Savings Bar */}
                      <div className="space-y-2">
                        <div className="w-full bg-red-100 rounded-lg h-5 sm:h-6 relative overflow-hidden">
                          <div className="absolute inset-0 bg-linear-to-r from-red-200 to-red-300 rounded-lg"></div>
                          <div 
                            className="absolute left-0 top-0 h-full bg-linear-to-r from-emerald-400 to-emerald-500 rounded-lg transition-all duration-700"
                            style={{
                              width: `${100 - calculateSavingsPercent(results)}%`
                            }}
                          ></div>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="text-xs font-semibold text-white drop-shadow-xs">
                              {getEstimateSign(isBestEstimated)}{t('percentageSaved', { percent: Math.round(calculateSavingsPercent(results)) })}
                            </span>
                          </div>
                        </div>
                        <div className="flex justify-between text-xs text-gray-500">
                          <span className="truncate pr-2">{t('savedAmount', { amount: formatEstimate(savings, isBestEstimated) })}</span>
                          <span className="whitespace-nowrap">{t('totalCostLabel')}</span>
                        </div>
                      </div>
                    </div>
                    
                    {/* Summary Badge */}
                    <div className="text-center">
                      <div className="space-y-2">
                        <div className="inline-flex items-center gap-1 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 bg-linear-to-r from-emerald-500 to-green-500 text-white rounded-full shadow-xs text-xs sm:text-sm">
                          <span>💰</span>
                          <span className="font-semibold truncate">{t('saveAnnually', { amount: formatEstimate(savings, isBestEstimated) })}</span>
                        </div>
                        <div className="text-xs text-gray-500 text-center">
                          {t('savedMonthly', { amount: formatEstimate(savings / 12, isBestEstimated) })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              )}

              {/* PDF Export Button, left out of the PDF like the mobile summary bar */}
              <div data-html2canvas-ignore="true" className="mt-6 p-4 bg-linear-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-200">
                <button
                  onClick={exportToPDF}
                  disabled={isExporting}
                  aria-busy={isExporting}
                  className="w-full flex items-center justify-center gap-3 px-6 py-3 bg-linear-to-r from-blue-500 to-indigo-600 text-white rounded-lg hover:from-blue-600 hover:to-indigo-700 disabled:opacity-70 disabled:cursor-wait transition-all duration-200 shadow-md hover:shadow-lg font-semibold"
                >
                  {isExporting ? (
                    <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white" aria-hidden="true"></span>
                  ) : (
                    <Download className="w-5 h-5" />
                  )}
                  <span>{t(isExporting ? 'exportPdfRunning' : 'exportPdf')}</span>
                </button>
              </div>

              {/* Support card, shown at the moment the user sees their savings */}
              {savings > 0 && (
                <div className="mt-6 p-4 sm:p-5 bg-linear-to-r from-amber-50 to-orange-50 rounded-lg border border-orange-200 text-center">
                  <div className="font-semibold text-gray-800 text-sm sm:text-base mb-1">{t('supportTitle')}</div>
                  <p className="text-xs sm:text-sm text-gray-600 mb-4">
                    {t('supportBody', { amount: formatEstimate(savings, isBestEstimated) })}
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <a
                      href={creatorLinks.kofi}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-linear-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white font-semibold text-sm rounded-full transition-all duration-200 shadow-md hover:shadow-lg"
                      data-umami-event="support-click"
                      data-umami-event-platform="kofi"
                      data-umami-event-placement="results"
                    >
                      <Coffee className="w-4 h-4" />
                      <span>{t('buyMeACoffee')}</span>
                    </a>
                    <a
                      href={creatorLinks.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-blue-700 hover:bg-blue-50 font-semibold text-sm rounded-full border border-blue-200 transition-all duration-200"
                      data-umami-event="linkedin-click"
                      data-umami-event-placement="results"
                    >
                      <Linkedin className="w-4 h-4" />
                      <span>{t('supportLinkedin')}</span>
                    </a>
                    {creatorLinks.website && (
                      <a
                        href={creatorLinks.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-gray-700 hover:bg-gray-50 font-semibold text-sm rounded-full border border-gray-200 transition-all duration-200"
                        data-umami-event="website-click"
                        data-umami-event-placement="results"
                      >
                        <Globe className="w-4 h-4" />
                        <span>{t('supportWebsite')}</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <Faq language={language} />

        {/* Footer with disclaimer */}
        <div className="px-4 py-6 bg-gray-50 rounded-lg border border-gray-200">
          <div className="max-w-4xl mx-auto text-xs sm:text-sm text-gray-600 leading-relaxed sm:leading-5">
            <div className="whitespace-pre-line text-left">
              {t('disclaimer').split('\n').map((line, index) => {
                // Handle full-line bold headings (start and end with **)
                if (line.startsWith('**') && line.endsWith('**')) {
                  return <div key={index} className="font-bold text-gray-800 mt-3 mb-2">{line.replace(/^\*\*|\*\*$/g, '')}</div>;
                } 
                // Handle bullet points
                else if (line.startsWith('•')) {
                  // Parse inline bold text in bullet points
                  const parts = line.split(/(\*\*[^*]+\*\*)/);
                  return (
                    <div key={index} className="ml-4 mb-1">
                      {parts.map((part, i) => {
                        if (part.startsWith('**') && part.endsWith('**')) {
                          return <span key={i} className="font-bold">{part.replace(/^\*\*|\*\*$/g, '')}</span>;
                        }
                        return part;
                      })}
                    </div>
                  );
                } 
                // Handle URLs (simple detection for https://)
                else if (line.startsWith('https://')) {
                  return (
                    <div key={index} className="mt-2">
                      <a 
                        href={line.trim()} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="text-blue-600 hover:text-blue-800 underline font-medium"
                      >
                        {line.trim()}
                      </a>
                    </div>
                  );
                }
                // Handle regular text with inline bold formatting and URLs
                else if (line.trim()) {
                  const parts = line.split(/(\*\*[^*]+\*\*|https:\/\/[^\s]+)/);
                  return (
                    <div key={index} className="mb-2">
                      {parts.map((part, i) => {
                        if (part.startsWith('**') && part.endsWith('**')) {
                          return <span key={i} className="font-bold">{part.replace(/^\*\*|\*\*$/g, '')}</span>;
                        } else if (part.startsWith('https://')) {
                          return (
                            <a 
                              key={i}
                              href={part.trim()} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="text-blue-600 hover:text-blue-800 underline font-medium"
                            >
                              {part.trim()}
                            </a>
                          );
                        }
                        return part;
                      })}
                    </div>
                  );
                } 
                // Handle empty lines
                else {
                  return <div key={index} className="mb-2"></div>;
                }
              })}
            </div>
          </div>
        </div>

        {/* Separate Creator/Support Section */}
        <div className="px-4 py-6 sm:py-8 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="max-w-4xl mx-auto text-center">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
              <div className="text-gray-700 font-medium text-sm sm:text-base">
                {t('createdBy')} Sirin Dudler
              </div>
              
              <div className="flex flex-wrap items-center justify-center gap-3">
                <a
                  href="https://www.linkedin.com/in/sirindudler/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 bg-white rounded-full shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-110 border border-blue-200 hover:border-blue-300"
                  title="LinkedIn"
                  data-umami-event="linkedin-click"
                  data-umami-event-url="https://www.linkedin.com/in/sirindudler/"
                >
                  <Linkedin className="w-5 h-5 text-blue-600 hover:text-blue-800" />
                </a>
                
                <a
                  href="https://github.com/sirindudler"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 bg-white rounded-full shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-110 border border-gray-200 hover:border-gray-300"
                  title="GitHub"
                  data-umami-event="github-click"
                  data-umami-event-url="https://github.com/sirindudler"
                >
                  <Github className="w-5 h-5 text-gray-700 hover:text-gray-900" />
                </a>

                <a
                  href={creatorLinks.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 bg-white rounded-full shadow-md hover:shadow-lg transition-all duration-200 transform hover:scale-110 border border-gray-200 hover:border-gray-300"
                  title={t('supportWebsite')}
                  data-umami-event="website-click"
                  data-umami-event-placement="footer"
                >
                  <Globe className="w-5 h-5 text-gray-700 hover:text-gray-900" />
                </a>
                
                <RouterLink
                  to="/visitors"
                  state={{ language }}
                  onClick={() => trackEvent('visitor-footer-click')}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-linear-to-r from-sky-700 to-sky-500 hover:from-sky-800 hover:to-sky-600 text-white font-semibold text-sm rounded-full transition-all duration-200 transform hover:scale-105 shadow-lg hover:shadow-xl border-2 border-white"
                  title={t('visitorBannerTitle')}
                >
                  <Mountain className="w-4 h-4" aria-hidden="true" />
                  <span>{t('visitorBannerButton')}</span>
                </RouterLink>

                <a
                  href="https://ko-fi.com/E1E81JHNXY"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 bg-linear-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600 text-white font-semibold text-sm rounded-full transition-all duration-200 transform hover:scale-105 shadow-lg hover:shadow-xl border-2 border-white"
                  title={t('buyMeACoffee')}
                  data-umami-event="support-click"
                  data-umami-event-platform="kofi"
                  data-umami-event-url="https://ko-fi.com/E1E81JHNXY"
                >
                  <Coffee className="w-4 h-4" />
                  <span>{t('buyMeACoffee')}</span>
                </a>
              </div>
            </div>
          </div>
        </div>

      </div>
      </div>

      {/* Mobile: live summary that follows the user while they edit inputs */}
      {results && !resultsInView && (
        <div
          data-html2canvas-ignore="true"
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none"
        >
          <button
            type="button"
            onClick={scrollToResults}
            className="pointer-events-auto w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-900 text-white shadow-xl shadow-slate-900/30 active:scale-[0.99] transition-transform"
          >
            <span className="min-w-0 text-left">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                {bestOptionBadge}
              </span>
              <span className="block text-sm font-semibold leading-snug text-balance">{results.bestOption.shortName}</span>
            </span>
            <span className="flex items-center gap-2 shrink-0">
              <span className="text-lg font-extrabold tabular">{formatEstimate(results.bestOption.total, isBestEstimated)}</span>
              <ChevronDown className="w-5 h-5 text-white/70" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}
    </>
  );
};

export default SBBCalculator;