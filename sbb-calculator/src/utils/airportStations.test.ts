import { isGenevaAirport } from './airportStations';

describe('isGenevaAirport', () => {
  test.each([
    'Genève-Aéroport', 'Genève Aéroport', 'Geneve-Aeroport', 'GENÈVE-AÉROPORT', 'genève aéroport', 'Gene\u0300ve-Ae\u0301roport',
    'Aéroport de Genève', 'Geneva Airport', 'Genf Flughafen', 'Flughafen Genf', 'Ginevra Aeroporto', "Aeroporto di Ginevra",
    'Genevra eroport', 'Genève, Aéroport', '  Genève-Aéroport  ', 'Genève–Aéroport'
  ])('should recognise "%s"', station => {
    expect(isGenevaAirport(station)).toBe(true);
  });

  test.each([
    '', 'Genève', 'Geneva', 'Genf', 'Genève-Champel', 'Genève-Sécheron', 'Flughafen', 'Zürich Flughafen', 'Zurich Airport', 'Zürich Aéroport',
    'Genf, Flughafenstrasse', 'Basel EuroAirport'
  ])('should not take "%s" for it', station => {
    expect(isGenevaAirport(station)).toBe(false);
  });
});
