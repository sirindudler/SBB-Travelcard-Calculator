import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { Language, translations } from './translations';

const mocks = vi.hoisted(() => ({
  loaded: [] as string[],
  offline: false,
  workerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
  html2canvas: vi.fn(),
  addPage: vi.fn(),
  addImage: vi.fn(),
  save: vi.fn()
}));

// The factories run on the first import of each library, like a chunk download in the browser
const load = vi.hoisted(() => (name: string, library: object) => {
  if (mocks.offline) throw new Error(`Failed to load ${name}`);
  mocks.loaded.push(name);
  return library;
});

vi.mock('pdfjs-dist', () =>
  load('pdfjs-dist', { getDocument: mocks.getDocument, GlobalWorkerOptions: mocks.workerOptions })
);
vi.mock('html2canvas', () => load('html2canvas', { default: mocks.html2canvas }));
vi.mock('jspdf', () =>
  load('jspdf', {
    default: class {
      internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
      addPage = mocks.addPage;
      rect = () => this;
      clip = () => this;
      discardPath = () => this;
      addImage = mocks.addImage;
      save = mocks.save;
    }
  })
);

const renderApp = () =>
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>
  );

const uploadPdf = (container: HTMLElement) => {
  fireEvent.click(screen.getByRole('tab', { name: 'PDF Upload' }));
  const file = new File(['%PDF-'], 'orders.pdf', { type: 'application/pdf' });
  fireEvent.change(container.querySelector('#pdf-upload')!, { target: { files: [file] } });
};

const clickExport = () => fireEvent.click(screen.getByRole('button', { name: 'Export to PDF' }));

// The order matters: a library that has loaded once stays loaded for the rest of the file
describe('PDF libraries', () => {
  beforeEach(() => {
    mocks.offline = false;
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('alert', vi.fn());
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('should not load with the calculator', () => {
    renderApp();
    expect(mocks.loaded).toEqual([]);
  });

  test('should show the import error when PDF.js cannot be loaded', async () => {
    mocks.offline = true;
    const { container } = renderApp();
    uploadPdf(container);

    expect(screen.getByText('Processing PDF...')).toBeInTheDocument();
    expect(await screen.findByText(/PDF Processing Error/)).toBeInTheDocument();
    expect(screen.queryByText('Processing PDF...')).not.toBeInTheDocument();
    expect(mocks.loaded).toEqual([]);
  });

  test('should show the export error when the export libraries cannot be loaded', async () => {
    mocks.offline = true;
    renderApp();
    clickExport();

    expect(screen.getByRole('button', { name: 'Creating PDF...' })).toBeDisabled();
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith('Error generating PDF. Please try again.'));
    expect(await screen.findByRole('button', { name: 'Export to PDF' })).toBeEnabled();
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(mocks.loaded).toEqual([]);
  });

  test('should load PDF.js and set its worker when a PDF is uploaded', async () => {
    mocks.getDocument.mockImplementation(() => {
      expect(mocks.workerOptions.workerSrc).toBe('/pdf.worker.min.js');
      const page = { getTextContent: async () => ({ items: [{ str: 'Zürich HB - Bern' }, { str: '51.00 CHF' }] }) };
      return { promise: Promise.resolve({ numPages: 2, getPage: async () => page }) };
    });
    const { container } = renderApp();
    uploadPdf(container);

    expect(await screen.findByText(/Extracted Total/)).toHaveTextContent('CHF 102');
    expect(mocks.loaded).toEqual(['pdfjs-dist']);
  });

  test('should load the export libraries when the results are exported', async () => {
    mocks.html2canvas.mockResolvedValue({ width: 100, height: 100, toDataURL: () => 'data:image/jpeg;base64,' });
    renderApp();
    clickExport();

    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(mocks.loaded).toEqual(expect.arrayContaining(['html2canvas', 'jspdf']));
    expect(window.alert).not.toHaveBeenCalled();
  });

  describe('while the results are exported', () => {
    const canvas = { width: 100, height: 100, toDataURL: () => 'data:image/jpeg;base64,' };
    const findButton = (name: string) => screen.findByRole('button', { name }, { timeout: 3000 });
    const waitForCapture = (count: number) =>
      waitFor(() => expect(mocks.html2canvas).toHaveBeenCalledTimes(count), { timeout: 3000 });

    beforeEach(() => {
      mocks.html2canvas.mockReset();
      mocks.save.mockReset();
    });

    test('should show a loading state that is not in the PDF, and ignore further clicks', async () => {
      let finishCapture = (_: typeof canvas) => {};
      mocks.html2canvas.mockReturnValue(new Promise(resolve => { finishCapture = resolve; }));
      renderApp();
      const button = screen.getByRole('button', { name: 'Export to PDF' });
      expect(button).toHaveAttribute('aria-busy', 'false');

      // Two clicks before the button can show the loading state, and one after
      act(() => { button.click(); button.click(); });
      expect(button).toHaveTextContent('Creating PDF...');
      expect(button).toHaveAttribute('aria-busy', 'true');
      expect(button).toBeDisabled();
      fireEvent.click(button);

      await waitForCapture(1);
      // html2canvas leaves out elements with this attribute
      expect(button).toHaveTextContent('Creating PDF...');
      expect(button.closest('[data-html2canvas-ignore]')).not.toBeNull();

      finishCapture(canvas);
      expect(await findButton('Export to PDF')).toBeEnabled();
      expect(button).toHaveAttribute('aria-busy', 'false');
      expect(mocks.html2canvas).toHaveBeenCalledTimes(1);
      expect(mocks.save).toHaveBeenCalledTimes(1);
    });

    describe('for a long page', () => {
      // One page of the PDF has room for 190 x 277 mm
      const makeCanvas = (pages: number, imgData = 'data:image/jpeg;base64,') =>
        ({ width: 190, height: 277 * pages, toDataURL: () => imgData });

      beforeEach(() => {
        mocks.addPage.mockReset();
        mocks.addImage.mockReset();
      });

      test.each([1, 8, 9, 20.5, 60])('should export all of its %d pages', async pages => {
        mocks.html2canvas.mockResolvedValue(makeCanvas(pages));
        renderApp();
        clickExport();
        await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1), { timeout: 3000 });

        const count = Math.ceil(pages);
        expect(mocks.addPage).toHaveBeenCalledTimes(count - 1);
        // Every page shows the next part of the image, and the last one reaches its end
        const positions = mocks.addImage.mock.calls.map(([, , , y]) => y);
        expect(positions).toEqual(Array.from({ length: count }, (_, page) => 10 - page * 277));
        expect(positions[count - 1] + 277 * pages).toBeLessThanOrEqual(287);
        expect(window.alert).not.toHaveBeenCalled();
      });

      // A canvas that is larger than the browser allows is empty, and its data URL is "data:,"
      test('should export it with a lower resolution when the canvas would be too large', async () => {
        mocks.html2canvas.mockResolvedValueOnce(makeCanvas(30, 'data:,')).mockResolvedValueOnce(makeCanvas(30));
        renderApp();
        clickExport();
        await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1), { timeout: 3000 });

        const [first, second] = mocks.html2canvas.mock.calls.map(([, options]) => options.scale);
        expect(first).toBe(2.5);
        expect(second).toBeLessThan(first);
        expect(mocks.addImage).toHaveBeenCalledTimes(30);
        expect(new Set(mocks.addImage.mock.calls.map(([imgData]) => imgData))).toEqual(new Set(['data:image/jpeg;base64,']));
        expect(window.alert).not.toHaveBeenCalled();
      });

      test('should show an error instead of saving empty pages', async () => {
        mocks.html2canvas.mockResolvedValue(makeCanvas(30, 'data:,'));
        renderApp();
        clickExport();
        await waitFor(() => expect(window.alert).toHaveBeenCalledWith(translations.en.exportPdfError), { timeout: 3000 });
        expect(mocks.save).not.toHaveBeenCalled();
      });
    });

    test('should allow another export after one that failed', async () => {
      mocks.html2canvas.mockRejectedValueOnce(new Error('Capture failed')).mockResolvedValueOnce(canvas);
      renderApp();
      clickExport();
      expect(screen.getByRole('button', { name: 'Creating PDF...' })).toBeDisabled();
      expect(await findButton('Export to PDF')).toBeEnabled();
      expect(window.alert).toHaveBeenCalledTimes(1);

      clickExport();
      await waitForCapture(2);
      await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
      expect(await findButton('Export to PDF')).toBeEnabled();
      expect(window.alert).toHaveBeenCalledTimes(1);
    });

    test.each<Language>(['en', 'de', 'fr', 'it', 'rm'])('should name the loading state in "%s"', async language => {
      mocks.html2canvas.mockResolvedValue(canvas);
      renderApp();
      fireEvent.change(screen.getByDisplayValue('English'), { target: { value: language } });
      fireEvent.click(screen.getByRole('button', { name: translations[language].exportPdf }));
      expect(translations[language].exportPdfRunning).toMatch(/\.\.\.$/);
      expect(screen.getByRole('button', { name: translations[language].exportPdfRunning })).toBeDisabled();
      expect(await findButton(translations[language].exportPdf)).toBeEnabled();
    });
  });
});
