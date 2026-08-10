import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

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
    expect(localStorage.getItem('headstart-eca-picker:v1')).toContain('"locale":"de"');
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
});
