import type { TranslationKey } from '../i18n';
import type {
  Activity, CatalogChange, CatalogFieldChange, CatalogSnapshot, ChildProfile, RetiredActivity, Session, Weekday,
} from '../types';
import { activitiesConflict, isEligibleForChild } from './planner';

export interface ReviewIssue {
  id: string;
  type: 'retired' | 'unknown' | 'ineligible' | 'unavailable' | 'changed' | 'conflict';
  activityId: string | null;
  title: string | null;
  reason: TranslationKey;
  details: TranslationKey[];
  day: Weekday | null;
  removable: boolean;
}

function mergeChange(existing: CatalogChange | undefined, incoming: CatalogChange): CatalogChange {
  if (!existing) return incoming;
  const fields = { ...existing.fields };
  for (const [field, value] of Object.entries(incoming.fields)) {
    const previous = fields[field as keyof typeof fields] as CatalogFieldChange | undefined;
    fields[field as keyof typeof fields] = previous ? { from: previous.from, to: value!.to } : value;
  }
  return { ...incoming, fields };
}

export function getMaterialChangesSince(catalog: CatalogSnapshot, revision: string): Map<string, CatalogChange> {
  if (!revision || revision === catalog.revision) return new Map();
  const startIndex = catalog.changeHistory.findIndex((set) => set.fromRevision === revision);
  const sets = catalog.changeHistory.slice(startIndex >= 0 ? startIndex : 0);
  const changes = new Map<string, CatalogChange>();
  for (const set of sets) {
    for (const change of set.changes) {
      if (change.type !== 'changed' || !Object.keys(change.fields).length) continue;
      changes.set(change.key, mergeChange(changes.get(change.key), change));
    }
  }
  return changes;
}

export function getActiveSelections(child: ChildProfile, activitiesById: Map<string, Activity>): Activity[] {
  return child.selectedActivityIds
    .map((id) => activitiesById.get(id))
    .filter((activity): activity is Activity => Boolean(activity?.selectable && isEligibleForChild(activity, child)));
}

export function buildReviewIssues(
  child: ChildProfile,
  activitiesById: Map<string, Activity>,
  retiredById: Map<string, RetiredActivity>,
  changesById: Map<string, CatalogChange>,
): ReviewIssue[] {
  const issues: ReviewIssue[] = [];
  const validSelections: Activity[] = [];

  for (const activityId of child.selectedActivityIds) {
    const retired = retiredById.get(activityId);
    if (retired) {
      issues.push({
        id: `retired:${activityId}`,
        type: 'retired',
        activityId,
        title: retired.activity.title,
        reason: retired.reason === 'invalid-source' ? 'invalidActivitySource' : 'retiredActivity',
        details: [],
        day: retired.activity.sessions[0]?.day ?? null,
        removable: true,
      });
      continue;
    }

    const activity = activitiesById.get(activityId);
    if (!activity) {
      issues.push({
        id: `unknown:${activityId}`, type: 'unknown', activityId, title: null, reason: 'unknownActivity',
        details: [], day: null, removable: true,
      });
      continue;
    }
    if (!isEligibleForChild(activity, child)) {
      issues.push({
        id: `ineligible:${activityId}`, type: 'ineligible', activityId, title: activity.title, reason: 'noLongerEligible',
        details: [], day: activity.sessions[0]?.day ?? null, removable: true,
      });
      continue;
    }
    if (!activity.selectable) {
      issues.push({
        id: `unavailable:${activityId}`, type: 'unavailable', activityId, title: activity.title, reason: 'activityUnavailable',
        details: [], day: activity.sessions[0]?.day ?? null, removable: true,
      });
      continue;
    }

    validSelections.push(activity);
    const change = changesById.get(activityId);
    if (change) {
      const details: TranslationKey[] = [];
      if (change.fields.sessions) details.push('scheduleChanged');
      if (change.fields.feeThb) details.push('feeChanged');
      if (change.fields.grades) details.push('gradesChanged');
      if (change.fields.title) details.push('titleChanged');
      if (change.fields.selectable) details.push('activityUnavailable');
      if (details.length) issues.push({
        id: `changed:${activityId}`, type: 'changed', activityId, title: activity.title, reason: details[0],
        details: details.slice(1), day: activity.sessions[0]?.day ?? null, removable: false,
      });
    }
  }

  for (let left = 0; left < validSelections.length; left += 1) {
    for (let right = left + 1; right < validSelections.length; right += 1) {
      const first = validSelections[left];
      const second = validSelections[right];
      const firstScheduleChange = changesById.get(first.key)?.fields.sessions;
      const secondScheduleChange = changesById.get(second.key)?.fields.sessions;
      if (!firstScheduleChange && !secondScheduleChange) continue;
      if (!activitiesConflict(first, second)) continue;
      const firstBefore = firstScheduleChange && Array.isArray(firstScheduleChange.from)
        ? { ...first, sessions: firstScheduleChange.from as Session[] }
        : first;
      const secondBefore = secondScheduleChange && Array.isArray(secondScheduleChange.from)
        ? { ...second, sessions: secondScheduleChange.from as Session[] }
        : second;
      if (activitiesConflict(firstBefore, secondBefore)) continue;
      issues.push({
        id: `conflict:${first.key}:${second.key}`,
        type: 'conflict',
        activityId: null,
        title: `${first.title} / ${second.title}`,
        reason: 'newConflict',
        details: [],
        day: first.sessions.find((session) => second.sessions.some((other) => other.day === session.day))?.day ?? null,
        removable: false,
      });
    }
  }

  return issues;
}
