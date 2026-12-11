import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearState, createInitialState, detectLocale, LEGACY_STORAGE_KEY, loadState, removePreviousChild, saveState, STORAGE_KEY, V1_STORAGE_KEY, V2_STORAGE_KEY } from './storage';

beforeEach(() => localStorage.clear());

describe('local planner state', () => {
  it('detects supported browser locales and falls back to English', () => {
    expect(detectLocale('de-DE')).toBe('de');
    expect(detectLocale('es-MX')).toBe('es');
    expect(detectLocale('ja-JP')).toBe('en');
  });

  it('restores, saves and clears versioned local state', () => {
    const state = { ...createInitialState('current'), locale: 'ru' as const };
    saveState(state);
    expect(loadState('current')).toEqual(state);
    clearState('current');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it.each([V1_STORAGE_KEY, V2_STORAGE_KEY])('starts a fresh plan and archives %s', (key) => {
    localStorage.setItem(key, JSON.stringify({
      locale: 'es', children: [{ id: 'kid', campus: 'chaofah', grade: 'year-2', nickname: 'L', selectedActivityIds: ['a'] }],
    }));
    const state = loadState('current');
    expect(state.version).toBe(3);
    expect(state.activeChildId).toBe('kid');
    expect(state.children[0].specialPrograms).toEqual([]);
    expect(state.children[0].selectedActivityIds).toEqual([]);
    expect(state.term1Children[0].selectedActivityIds).toEqual(['a']);
    expect(state.catalogRevision).toBe('current');
    expect(state.newPeriodSeen).toBe(false);
    expect(state.locale).toBe('es');
    saveState({ ...state, newPeriodSeen: true });
    expect(loadState('next').newPeriodSeen).toBe(true);
    expect(loadState('next').announcementRevisionSeen).toBe('current');
    expect(localStorage.getItem(key)).not.toBeNull();
    removePreviousChild('kid');
    expect(JSON.parse(localStorage.getItem(key)!).children).toEqual([]);
    clearState('next');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('repairs an unversioned legacy record', () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({
      locale: 'es', children: [{ id: 'kid', campus: 'chaofah', grade: 'year-2', nickname: 'L' }],
    }));
    expect(loadState('current').children[0].selectedActivityIds).toEqual([]);
  });

  it('recovers from corrupted data', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem(STORAGE_KEY, '{bad json');
    expect(loadState().children).toEqual([]);
    warn.mockRestore();
  });
});
