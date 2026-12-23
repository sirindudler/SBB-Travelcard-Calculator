import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import type { jsPDFOptions } from 'jspdf';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

const mocks = vi.hoisted(() => ({ canvas: {}, output: '' }));

vi.mock('html2canvas', () => ({ default: async () => mocks.canvas }));
// The real library, but it keeps the PDF instead of downloading it
vi.mock('jspdf', async importOriginal => {
  const { jsPDF } = await importOriginal<typeof import('jspdf')>();
  return {
    default: function (options: jsPDFOptions) {
      const pdf = new jsPDF(options);
      return Object.assign(pdf, { save: () => { mocks.output = pdf.output(); } });
    }
  };
});

/** Only the header of a JPEG, which is all that jsPDF reads */
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/wAARCAABAAEDASIAAhEBAxEB/9k=';

const PAGE_HEIGHT = 297;
const toMm = (points: string) => Number(points) * 25.4 / 72;

/** For every page the part of the image that is visible, and where it is on the page. All in mm from the top. */
const readPages = (output: string) =>
  output.split('endstream')
    .map(part => part.slice(part.lastIndexOf('stream\n')))
    .filter(stream => / Do\b/.test(stream))
    .map(stream => {
      const [, height, bottom] = stream.match(/([\d.-]+) [\d.-]+ ([\d.-]+) cm\n\/\w+ Do/)!;
      const imageTop = PAGE_HEIGHT - toMm(bottom) - toMm(height);
      const imageBottom = PAGE_HEIGHT - toMm(bottom);
      // A rectangle that everything after it is clipped to. The whole page without one
      const clip = stream.match(/[\d.-]+ ([\d.-]+) [\d.-]+ ([\d.-]+) re\nW\nn\n[^]* Do/);
      const clipTop = clip ? PAGE_HEIGHT - toMm(clip[1]) : 0;
      const clipBottom = clip ? clipTop - toMm(clip[2]) : PAGE_HEIGHT;
      const top = Math.max(imageTop, clipTop);
      const bottomEdge = Math.min(imageBottom, clipBottom);
      return { top, bottom: bottomEdge, from: top - imageTop, to: bottomEdge - imageTop };
    });

beforeEach(() => {
  mocks.output = '';
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('scrollTo', () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Pages of the exported PDF', () => {
  // One page has room for 190 x 277 mm between its margins of 10 mm
  test.each([0.5, 0.99, 1.5, 2.5, 8.9])('should show every part of an image for %d pages exactly once', async pages => {
    mocks.canvas = { width: 1900, height: 2770 * pages, toDataURL: () => JPEG };
    render(<MemoryRouter><App /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Export to PDF' }));
    await vi.waitFor(() => expect(mocks.output).not.toBe(''), { timeout: 3000 });

    const parts = readPages(mocks.output);
    expect(parts).toHaveLength(Math.ceil(pages));
    parts.forEach((part, page) => {
      const height = Math.min(1, pages - page) * 277;
      expect(part.top).toBeCloseTo(10, 1);
      expect(part.bottom).toBeCloseTo(10 + height, 1);
      expect(part.from).toBeCloseTo(page * 277, 1);
      expect(part.to).toBeCloseTo(page * 277 + height, 1);
    });
  });
});
