import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearState, detectLocale, LEGACY_STORAGE_KEY, loadState, saveState, STORAGE_KEY } from './storage';
import type { PlannerState } from '../types';

beforeEach(() => localStorage.clear());

describe('local planner state', () => {
  it('detects supported browser locales and falls back to English', () => {
    expect(detectLocale('de-DE')).toBe('de');
    expect(detectLocale('es-MX')).toBe('es');
    expect(detectLocale('ja-JP')).toBe('en');
  });

  it('restores, saves and clears versioned local state', () => {
    const state: PlannerState = { version: 1, locale: 'ru', activeChildId: null, children: [] };
    saveState(state);
    expect(loadState()).toEqual(state);
    clearState();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('migrates an unversioned legacy record and repairs missing arrays', () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({
      locale: 'es', children: [{ id: 'kid', campus: 'chaofah', grade: 'year-2', nickname: 'L', selectedActivityIds: ['a'] }],
    }));
    const state = loadState();
    expect(state.version).toBe(1);
    expect(state.activeChildId).toBe('kid');
    expect(state.children[0].specialPrograms).toEqual([]);
  });

  it('recovers from corrupted data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem(STORAGE_KEY, '{bad json');
    expect(loadState().children).toEqual([]);
    warn.mockRestore();
  });
});
