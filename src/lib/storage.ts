import { locales, type Locale, type PlannerState } from '../types';

export const STORAGE_KEY = 'headstart-eca-picker:v1';
export const LEGACY_STORAGE_KEY = 'headstart-eca-picker';

export function detectLocale(language = navigator.language): Locale {
  const base = language.toLowerCase().split('-')[0];
  return locales.includes(base as Locale) ? (base as Locale) : 'en';
}

export function createInitialState(): PlannerState {
  return {
    version: 1,
    locale: detectLocale(),
    children: [],
    activeChildId: null,
  };
}

export function loadState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return createInitialState();
    const value = JSON.parse(raw) as Partial<PlannerState>;
    if (!Array.isArray(value.children)) return createInitialState();
    const children = value.children.filter(isStoredChild).map((child) => ({
      ...child,
      nickname: typeof child.nickname === 'string' ? child.nickname : '',
      specialPrograms: Array.isArray(child.specialPrograms) ? child.specialPrograms : [],
      selectedActivityIds: Array.isArray(child.selectedActivityIds) ? child.selectedActivityIds : [],
    }));
    return {
      version: 1,
      locale: locales.includes(value.locale as Locale) ? (value.locale as Locale) : detectLocale(),
      children,
      activeChildId: children.some((child) => child.id === value.activeChildId) ? value.activeChildId! : children[0]?.id ?? null,
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: PlannerState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  localStorage.removeItem(LEGACY_STORAGE_KEY);
}

export function clearState(): PlannerState {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(LEGACY_STORAGE_KEY);
  return createInitialState();
}

function isStoredChild(value: unknown): value is PlannerState['children'][number] {
  if (!value || typeof value !== 'object') return false;
  const child = value as Record<string, unknown>;
  return typeof child.id === 'string' && typeof child.campus === 'string' && typeof child.grade === 'string';
}
