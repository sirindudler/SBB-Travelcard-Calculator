// The station is called Genève-Aéroport. SBB also finds it by its names in the other languages.
const GENEVA = ['geneve', 'geneva', 'genf', 'ginevra', 'genevra'];
const AIRPORT = ['aeroport', 'airport', 'flughafen', 'aeroporto', 'eroport'];

/** True for the station at Geneva airport, however the user writes it: with or without accents, hyphens and capital letters */
export const isGenevaAirport = (station: string): boolean => {
  const words = station.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().split(/[^a-z]+/);
  return words.some(word => GENEVA.includes(word)) && words.some(word => AIRPORT.includes(word));
};
