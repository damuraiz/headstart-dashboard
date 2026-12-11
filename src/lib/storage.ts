import period from '../data/period.json';
import { campuses, grades, locales, type ChildProfile, type Locale, type PlannerState } from '../types';

export const V1_STORAGE_KEY = 'headstart-eca-picker:v1';
export const V2_STORAGE_KEY = 'headstart-eca-picker:v2';
export const STORAGE_KEY = 'headstart-eca-picker:v3';
export const LEGACY_STORAGE_KEY = 'headstart-eca-picker';
const previousKeys = [V2_STORAGE_KEY, V1_STORAGE_KEY, LEGACY_STORAGE_KEY];

export function detectLocale(language = navigator.language): Locale {
  const base = language.toLowerCase().split('-')[0];
  return locales.includes(base as Locale) ? (base as Locale) : 'en';
}

export function createInitialState(catalogRevision = ''): PlannerState {
  return {
    version: 3,
    periodId: period.id,
    locale: detectLocale(),
    children: [],
    activeChildId: null,
    catalogRevision,
    announcementRevisionSeen: catalogRevision,
    term1Children: [],
    newPeriodSeen: true,
  };
}

export function loadState(catalogRevision = ''): PlannerState {
  const initial = createInitialState(catalogRevision);
  try {
    const current = readState(STORAGE_KEY);
    if (current?.version === 3 && current.periodId === period.id && Array.isArray(current.children)) {
      const children = readChildren(current.children);
      return {
        ...initial, children,
        locale: storedLocale(current.locale, initial.locale),
        activeChildId: activeId(children, current.activeChildId),
        catalogRevision: typeof current.catalogRevision === 'string' ? current.catalogRevision : catalogRevision,
        announcementRevisionSeen: typeof current.announcementRevisionSeen === 'string' ? current.announcementRevisionSeen : catalogRevision,
        term1Children: readChildren(current.term1Children),
        newPeriodSeen: current.newPeriodSeen !== false,
      };
    }

    const previous = previousKeys.map(readState).find((value) => Array.isArray(value?.children));
    if (previous) {
      const term1Children = readChildren(previous.children);
      const children = term1Children.map((child) => ({ ...child, selectedActivityIds: [], schoolActivityIds: [] }));
      return {
        ...initial, children, term1Children,
        locale: storedLocale(previous.locale, initial.locale),
        activeChildId: activeId(children, previous.activeChildId),
        newPeriodSeen: children.length === 0,
      };
    }
  } catch {
    // Planning can still work when browser storage is unavailable.
  }
  return initial;
}

export function saveState(state: PlannerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Keep the current session usable if storage is disabled or full.
  }
}

export function clearState(catalogRevision = ''): PlannerState {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Storage is unavailable. */ }
  clearPreviousState();
  return createInitialState(catalogRevision);
}

// Keep old state available to the former deployment until a user removes data.
function clearPreviousState(): void {
  try { previousKeys.forEach((key) => localStorage.removeItem(key)); } catch { /* Storage is unavailable. */ }
}

export function removePreviousChild(id: string): void {
  try {
    for (const key of previousKeys) {
      const state = readState(key);
      if (!Array.isArray(state?.children)) continue;
      const children = state.children.filter((child) => child?.id !== id);
      if (children.length !== state.children.length) localStorage.setItem(key, JSON.stringify({ ...state, children }));
    }
  } catch { /* Storage is unavailable. */ }
}

function isStoredChild(value: unknown): value is ChildProfile {
  if (!value || typeof value !== 'object') return false;
  const child = value as Record<string, unknown>;
  return typeof child.id === 'string' && campuses.includes(child.campus as ChildProfile['campus']) && grades.includes(child.grade as ChildProfile['grade']);
}

function readChildren(value: unknown): ChildProfile[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isStoredChild).map((child) => {
    const selectedActivityIds = stringIds(child.selectedActivityIds);
    return {
      id: child.id, campus: child.campus, grade: child.grade,
      nickname: typeof child.nickname === 'string' ? child.nickname : '',
      specialPrograms: Array.isArray(child.specialPrograms)
        ? child.specialPrograms.filter((program) => ['booster', 'eal', 'aen', 'vapp'].includes(program)) : [],
      selectedActivityIds,
      schoolActivityIds: stringIds(child.schoolActivityIds).filter((id) => selectedActivityIds.includes(id)),
    };
  });
}

function stringIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : [];
}

function activeId(children: ChildProfile[], id: unknown): string | null {
  return children.find((child) => child.id === id)?.id ?? children[0]?.id ?? null;
}

function storedLocale(value: unknown, fallback: Locale): Locale {
  return locales.includes(value as Locale) ? value as Locale : fallback;
}

function readState(key: string): Partial<PlannerState> | undefined {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : undefined;
    return parsed && typeof parsed === 'object' ? parsed as Partial<PlannerState> : undefined;
  } catch {
    return undefined;
  }
}
