import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Visitors from './Visitors';
import { visitorTranslations } from './visitorTranslations';

const renderAt = (language: string) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/visitors', state: { language } }]}>
      <Visitors />
    </MemoryRouter>
  );

describe('Visitor guide', () => {
  test('should have every English key in all other languages', () => {
    const englishKeys = Object.keys(visitorTranslations.en);
    ['de', 'fr', 'it'].forEach(language => {
      const missing = englishKeys.filter(key => !visitorTranslations[language][key]);
      expect(missing).toEqual([]);
    });
  });

  test('should render the guide with a recommended option', () => {
    renderAt('en');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Visiting Switzerland?');
    expect(screen.getByText('Our pick for your trip')).toBeInTheDocument();
    expect(screen.getByText('What is Interrail (and Eurail)?')).toBeInTheDocument();
  });

  test('should price the whole group and let children travel free with a pass', () => {
    renderAt('en');
    // Default: two adults, 7 days, 4 travel days at CHF 55, one mountain trip
    expect(screen.getByText('Total for 2 travellers')).toBeInTheDocument();
    expect(screen.getAllByText('CHF 650').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Children +' }));
    expect(screen.getByText('Total for 3 travellers')).toBeInTheDocument();
    expect(screen.getAllByText('CHF 650').length).toBeGreaterThan(0);
    expect(screen.getByText(/children free with the Swiss Family Card/)).toBeInTheDocument();
  });

  test('should keep at least one adult or youth in the group', () => {
    renderAt('en');
    const removeAdult = screen.getByRole('button', { name: 'Adults −' });
    fireEvent.click(removeAdult);
    expect(removeAdult).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Youth +' }));
    expect(removeAdult).not.toBeDisabled();
  });

  test.each([
    ['en', '1day', '2days'],
    ['de', '1Tag', '2Tage'],
    ['fr', '1jour', '2jours'],
    ['it', '1giorno', '2giorni']
  ])('should use the singular for one day in "%s"', (language, one, two) => {
    renderAt(language);
    // The days in Switzerland, and the days with longer train trips that they limit
    const labels = [visitorTranslations[language].stayDaysLabel, visitorTranslations[language].travelDaysLabel];
    const readDays = () => labels.map(label => screen.getByRole('button', { name: `${label} −` }).nextElementSibling!.textContent);
    const removeDay = screen.getByRole('button', { name: `${labels[0]} −` });

    // Default: 7 days, 4 of them with longer trips
    [6, 5, 4, 3, 2].forEach(() => fireEvent.click(removeDay));
    expect(readDays()).toEqual([two, two]);
    fireEvent.click(removeDay);
    expect(readDays()).toEqual([one, one]);
  });

  test.each([
    ['en', 'en', '0days'],
    ['de', 'de', '0Tage'],
    // French uses the singular for zero
    ['fr', 'fr', '0jour'],
    ['it', 'it', '0giorni'],
    // The guide is in English for Romansh
    ['rm', 'en', '0days']
  ])('should show no days with longer trips in "%s"', (language, textLanguage, none) => {
    renderAt(language);
    const removeDay = screen.getByRole('button', { name: `${visitorTranslations[textLanguage].travelDaysLabel} −` });
    // Default: 4 days
    [3, 2, 1, 0].forEach(() => fireEvent.click(removeDay));
    expect(removeDay.nextElementSibling).toHaveTextContent(new RegExp(`^${none}$`));
  });

  test('should open in the language chosen in the calculator', () => {
    renderAt('fr');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Vacances en Suisse');
  });

  test('should fall back to English for Romansh', () => {
    renderAt('rm');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Visiting Switzerland?');
  });
});
