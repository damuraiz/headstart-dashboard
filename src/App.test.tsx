import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createInitialState, STORAGE_KEY, V2_STORAGE_KEY } from './lib/storage';
import snapshot from './data/activities.generated.json';

const toBlob = vi.hoisted(() => vi.fn());
vi.mock('html-to-image', () => ({ toBlob }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('crypto', { randomUUID: () => 'child-1' });
});

describe('app flow', () => {
  it('shows the thank-you link in both the header and footer', () => {
    render(<App />);
    const links = screen.getAllByRole('link', { name: 'Say thanks' });
    expect(links).toHaveLength(2);
    links.forEach((link) => expect(link).toHaveAttribute('href', 'https://www.buymeacoffee.com/damuraiz'));
  });

  it('creates a child and opens the eligible activity planner', () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add child' })[0]);
    fireEvent.change(screen.getByLabelText('Name or nickname (optional)'), { target: { value: 'Kira' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('heading', { name: 'Kira' })).toBeInTheDocument();
    expect(screen.getByText(/Chaofah City · Year 1/)).toBeInTheDocument();
    expect(screen.getAllByText('Monday').length).toBeGreaterThan(0);
  });

  it('switches the entire shell to German and keeps the choice locally', () => {
    const { container } = render(<App />);
    expect(container.querySelector('.language-flag')).toHaveTextContent('🇬🇧');
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'de' } });
    expect(screen.getAllByText('Kind hinzufügen').length).toBeGreaterThan(0);
    expect(container.querySelector('.language-flag')).toHaveTextContent('🇩🇪');
    expect(localStorage.getItem(STORAGE_KEY)).toContain('"locale":"de"');
  });

  it('lists other-world languages after the primary languages and applies their icons', () => {
    const { container } = render(<App />);
    const selector = screen.getByRole('combobox', { name: 'Language' });
    expect(selector.querySelectorAll('option')).toHaveLength(12);
    expect(selector.querySelector('optgroup')?.label).toBe('Other worlds');
    expect(Array.from(selector.querySelectorAll('option')).slice(-5).map((option) => option.textContent)).toEqual([
      'tlhIngan Hol', 'Quenya', 'Pirate English', 'Latina', 'High Valyrian',
    ]);

    fireEvent.change(selector, { target: { value: 'pirate' } });
    expect(screen.getByRole('heading', { name: 'ECA Treasure Map' })).toBeInTheDocument();
    expect(container.querySelector('.language-flag')).toHaveTextContent('🏴‍☠️');
  });

  it('shows the aggregated catalogue update once to a returning family', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...createInitialState('older-term-23-revision'),
      locale: 'en',
      activeChildId: 'kid',
      children: [{ id: 'kid', campus: 'chaofah', grade: 'year-7', nickname: 'Kira', specialPrograms: [], selectedActivityIds: [] }],
    }));
    render(<App />);
    expect(screen.getByRole('heading', { name: 'The school updated the ECA catalogue' })).toBeInTheDocument();
    expect(screen.getByText(/Please review your family summary before booking/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('heading', { name: 'The school updated the ECA catalogue' })).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toMatch(/"announcementRevisionSeen":"[a-f0-9]{64}"/);
  });

  it('archives a Term 1 plan with old prices and starts the new plan empty', async () => {
    localStorage.setItem(V2_STORAGE_KEY, JSON.stringify({
      version: 2, locale: 'en', activeChildId: 'kid',
      children: [{ id: 'kid', campus: 'chaofah', grade: 'year-3', nickname: 'Child', specialPrograms: [], selectedActivityIds: ['chaofah:6E15B4DC'] }],
    }));
    const { container } = render(<App />);
    expect(screen.getByRole('heading', { name: 'Plan your Terms 2 & 3 ECAs' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Term 1 archive' }));
    expect(await screen.findByText('Dance_Cheerleading: Years 3 & 4')).toBeInTheDocument();
    expect(container.querySelector('.family-total strong')).toHaveTextContent(/6,000/);
    fireEvent.click(screen.getByRole('button', { name: 'Family summary' }));
    expect(screen.getByText('No activities selected yet.')).toBeInTheDocument();
    expect(container.querySelector('.family-total strong')).toHaveTextContent(/0/);
    expect(screen.queryByText('Dance_Cheerleading: Years 3 & 4')).not.toBeInTheDocument();
  });

  it.each([
    ['Family summary', 'Terms 2 & 3 · 2026–2027', 'headstart-eca-term-2-3.png'],
    ['Term 1 archive', 'Term 1 · 2026–2027', 'headstart-eca-term-1.png'],
  ])('prints and exports the correct period from %s', async (view, periodLabel, fileName) => {
    localStorage.setItem(V2_STORAGE_KEY, JSON.stringify({
      version: 2, locale: 'en', activeChildId: 'kid',
      children: [{ id: 'kid', campus: 'chaofah', grade: 'year-3', specialPrograms: [], selectedActivityIds: [] }],
    }));
    let downloadedName = '';
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });
    class ExportUrl extends URL {
      static createObjectURL = vi.fn(() => 'blob:summary');
      static revokeObjectURL = vi.fn();
    }
    vi.stubGlobal('URL', ExportUrl);
    let captured: { exporting: boolean; text: string | null } | undefined;
    toBlob.mockImplementation(async (sheet: HTMLElement) => {
      captured = { exporting: sheet.classList.contains('is-exporting-png'), text: sheet.textContent };
      return new Blob([], { type: 'image/png' });
    });
    try {
      render(<App />);
      fireEvent.click(screen.getAllByRole('button', { name: view })[0]);
      const summary = await screen.findByRole('region', { name: view });
      expect(within(summary).getByText(periodLabel)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Print' }));
      expect(print).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Download PNG' }));
      await waitFor(() => expect(downloadedName).toBe(fileName));
      expect(captured?.exporting).toBe(true);
      expect(captured?.text).toContain(periodLabel);
      expect(captured?.text).toContain('https://headstart.dnx.team/');
      expect(ExportUrl.revokeObjectURL).toHaveBeenCalledWith('blob:summary');
    } finally {
      print.mockRestore();
      click.mockRestore();
      toBlob.mockReset();
      vi.unstubAllGlobals();
    }
  });

  it('adds a specific school confirmation and protects it against ordinary replacement', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...createInitialState(snapshot.revision), locale: 'en', activeChildId: 'kid',
      children: [{ id: 'kid', campus: 'chaofah', grade: 'year-3', nickname: 'Child', specialPrograms: [], selectedActivityIds: [] }],
    }));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Activity planner' }));
    fireEvent.click(screen.getByRole('button', { name: 'School assignments' }));
    const ealCard = screen.getByRole('heading', { name: 'EAL: Years 3 to 6' }).closest('article')!;
    fireEvent.click(within(ealCard).getByRole('button', { name: 'Mark as school-confirmed' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark as school-confirmed' }));
    expect(within(ealCard).getByRole('button', { name: 'Confirmed by school' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]);
    const club = screen.getByRole('heading', { name: 'Around the World Club: Years 3 & 4' }).closest('article')!;
    fireEvent.click(within(club).getByRole('button', { name: 'Choose activities' }));
    const conflict = within(screen.getByRole('dialog'));
    expect(conflict.getByText(/school-confirmed activity already uses this time/)).toBeInTheDocument();
    expect(conflict.queryByRole('button', { name: 'Replace conflicting choice' })).not.toBeInTheDocument();
    fireEvent.click(conflict.getByRole('button', { name: 'Keep current schedule' }));
    fireEvent.click(screen.getByRole('button', { name: 'Family summary' }));
    expect(screen.getByText('EAL: Years 3 to 6')).toBeInTheDocument();
    expect(screen.queryByText('Around the World Club: Years 3 & 4')).not.toBeInTheDocument();
  });
});
