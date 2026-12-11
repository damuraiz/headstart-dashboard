import type {
  Activity,
  CategoryFilter,
  ChildProfile,
  Grade,
  ProgramKind,
  Session,
  TimeFilter,
  Weekday,
} from '../types';
import period from '../data/period.json';

export const term1Pricing = { freeLimit: 2, extraFeeThb: 5_000 };

export function schoolSection(grade: Grade): 'foundation' | 'primary' | 'secondary' {
  if (!grade.startsWith('year-')) return 'foundation';
  return Number(grade.slice(5)) <= 6 ? 'primary' : 'secondary';
}

export function formatGrade(grade: Grade): string {
  if (grade === 'preschool') return 'Preschool';
  if (grade === 'early-years') return 'Early Years';
  if (grade === 'reception') return 'Reception';
  return `Year ${grade.replace('year-', '')}`;
}

export function isEligibleForChild(activity: Activity, child: ChildProfile, includeSchoolPrograms = false): boolean {
  if (activity.campus !== child.campus) return false;
  const gradeNotListedForReservation = activity.schoolPlacement === 'reserved' && activity.grades.length === 0;
  if (!activity.grades.includes(child.grade) && !gradeNotListedForReservation) return false;
  if (isSpecialKind(activity.kind) && !includeSchoolPrograms && !child.specialPrograms.includes(activity.kind) && !isSchoolConfirmed(child, activity.key)) return false;
  return true;
}

export function isSchoolConfirmed(child: ChildProfile, activityId: string): boolean {
  return child.schoolActivityIds?.includes(activityId) ?? false;
}

export function isSpecialKind(kind: ProgramKind): kind is 'booster' | 'vapp' | 'aen' | 'eal' {
  return kind === 'booster' || kind === 'vapp' || kind === 'aen' || kind === 'eal';
}

export function sessionsOverlap(a: Session, b: Session): boolean {
  return a.day === b.day && a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function activitiesConflict(a: Activity, b: Activity): boolean {
  return a.sessions.some((sessionA) => b.sessions.some((sessionB) => sessionsOverlap(sessionA, sessionB)));
}

export function getConflicts(target: Activity, selected: Activity[]): Activity[] {
  return selected.filter((activity) => activity.key !== target.key && activitiesConflict(target, activity));
}

export function calculateChildPricing(selected: Activity[], grade: Grade, archived = false) {
  const rules = archived ? term1Pricing : period;
  const useQuota = archived || schoolSection(grade) !== 'foundation';
  const quotaActivities = useQuota ? selected.filter((activity) => activity.quotaBased) : [];
  const boosters = archived ? [] : quotaActivities.filter((activity) => activity.kind === 'booster');
  const programme = (activity: Activity) => activity.title.replace(/\s*[-_]?\s*Session\s*\d+\b.*$/i, '').trim().toLowerCase();
  const assignedProgrammes = new Set(boosters.map(programme));
  const academicProgrammes = new Set(boosters.filter((activity) => !/\bswim(?:ming)?\b/i.test(activity.title)).map(programme));
  const ordinaryAllowance = Math.max(rules.freeLimit - assignedProgrammes.size, academicProgrammes.size >= 2 ? 1 : 0);
  const freeKeys = new Set(quotaActivities.filter((activity) => archived || activity.kind !== 'booster')
    .slice(0, ordinaryAllowance).map((activity) => activity.key));

  const prices = new Map<string, number | null>();
  let extraCount = 0;
  let paidCost = 0;
  let unknownFeeCount = 0;
  for (const activity of selected) {
    const isQuotaActivity = useQuota && activity.quotaBased && (archived || activity.kind !== 'booster');
    const price = activity.feeThb === null ? null : isQuotaActivity
      ? (freeKeys.has(activity.key) ? 0 : rules.extraFeeThb) : activity.feeThb;
    prices.set(activity.key, price);
    if (price === null) unknownFeeCount += 1;
    else if (isQuotaActivity && price > 0) extraCount += 1;
    else if (!isQuotaActivity) paidCost += price;
  }
  const freeCount = new Set(boosters.filter((activity) => prices.get(activity.key) === 0).map(programme)).size
    + quotaActivities.filter((activity) => freeKeys.has(activity.key) && prices.get(activity.key) === 0).length;
  const extraCost = extraCount * rules.extraFeeThb;
  return { prices, freeCount, extraCount, extraCost, paidCost, unknownFeeCount, total: extraCost + paidCost };
}

export function getEffectivePrice(activity: Activity, selected: Activity[], grade: Grade, conflicts: Activity[]): number | null {
  const replaceable = new Set(conflicts.map((item) => item.key));
  const choices = selected.some((item) => item.key === activity.key)
    ? selected : [...selected.filter((item) => !replaceable.has(item.key)), activity];
  return calculateChildPricing(choices, grade).prices.get(activity.key) ?? null;
}

export function activityMatchesTime(activity: Activity, filter: TimeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'weekend') return activity.sessions.some((session) => session.day === 'saturday');
  if (filter === 'early') return activity.sessions.some((session) => session.day !== 'saturday' && session.startMinutes < 15 * 60);
  if (filter === 'standard') {
    return activity.sessions.some(
      (session) => session.day !== 'saturday' && session.startMinutes >= 15 * 60 && session.endMinutes <= 16 * 60 + 30,
    );
  }
  return activity.sessions.some((session) => session.day !== 'saturday' && session.endMinutes > 16 * 60 + 30);
}

export function activityMatchesCategory(activity: Activity, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'schoolAssignments') return Boolean(activity.schoolPlacement);
  if (filter === 'headstart') return activity.kind === 'headstart' || activity.kind === 'booster';
  if (filter === 'paid') return activity.kind === 'paid-headstart';
  return activity.kind === filter;
}

export function activityOccursOn(activity: Activity, day: Weekday | 'all'): boolean {
  return day === 'all' || activity.sessions.some((session) => session.day === day);
}

export function firstSessionForDay(activity: Activity, day: Weekday): Session | undefined {
  return activity.sessions.find((session) => session.day === day);
}

export function sortActivitiesForDay(activities: Activity[], day: Weekday): Activity[] {
  return [...activities].sort((a, b) => {
    const sessionA = firstSessionForDay(a, day);
    const sessionB = firstSessionForDay(b, day);
    return (sessionA?.startMinutes ?? 9_999) - (sessionB?.startMinutes ?? 9_999) || a.title.localeCompare(b.title);
  });
}
