import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

const mocks = vi.hoisted(() => ({
  loaded: [] as string[],
  offline: false,
  workerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
  html2canvas: vi.fn(),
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
      addPage = () => {};
      addImage = () => {};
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

    await waitFor(() => expect(window.alert).toHaveBeenCalledWith('Error generating PDF. Please try again.'));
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
});
