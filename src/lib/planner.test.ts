import { describe, expect, it } from 'vitest';
import {
  activitiesConflict, activityMatchesCategory, activityMatchesTime, activityOccursOn,
  calculateChildPricing, getConflicts, getEffectivePrice, isEligibleForChild,
} from './planner';
import type { Activity, ChildProfile, Session } from '../types';

const monday = session('monday', 15 * 60, 16 * 60);
const wednesday = session('wednesday', 15 * 60, 16 * 60);

describe('catalog filters', () => {
  const child: ChildProfile = { id: 'c', nickname: '', campus: 'chaofah', grade: 'year-3', specialPrograms: [], selectedActivityIds: [] };

  it('filters campus, grade, category, day and time', () => {
    const activity = makeActivity({ grades: ['year-3'], sessions: [monday] });
    expect(isEligibleForChild(activity, child)).toBe(true);
    expect(isEligibleForChild({ ...activity, campus: 'cherngtalay' }, child)).toBe(false);
    expect(isEligibleForChild({ ...activity, grades: ['year-4'] }, child)).toBe(false);
    expect(activityMatchesCategory(activity, 'headstart')).toBe(true);
    expect(activityMatchesTime(activity, 'standard')).toBe(true);
    expect(activityOccursOn(activity, 'monday')).toBe(true);
    expect(activityOccursOn(activity, 'tuesday')).toBe(false);
  });

  it('only exposes assigned special programmes', () => {
    const booster = makeActivity({ kind: 'booster' });
    expect(isEligibleForChild(booster, child)).toBe(false);
    expect(isEligibleForChild(booster, { ...child, specialPrograms: ['booster'] })).toBe(true);
  });
});

describe('conflicts', () => {
  it('detects ordinary and multi-day overlaps', () => {
    const multi = makeActivity({ key: 'multi', sessions: [monday, wednesday] });
    const overlapping = makeActivity({ key: 'overlap', sessions: [session('wednesday', 15 * 60 + 30, 16 * 60 + 30)] });
    const separate = makeActivity({ key: 'separate', sessions: [session('tuesday', 15 * 60, 16 * 60)] });
    expect(activitiesConflict(multi, overlapping)).toBe(true);
    expect(activitiesConflict(multi, separate)).toBe(false);
    expect(getConflicts(multi, [overlapping, separate])).toEqual([overlapping]);
  });
});

describe('pricing', () => {
  it('charges after two quota activities and adds paid programmes once', () => {
    const selected = [
      makeActivity({ key: 'one' }), makeActivity({ key: 'two' }), makeActivity({ key: 'three' }),
      makeActivity({ key: 'paid', kind: 'academy', quotaBased: false, feeThb: 12_000, sessions: [monday, wednesday] }),
    ];
    expect(calculateChildPricing(selected, 'year-3')).toMatchObject({ freeCount: 2, extraCount: 1, extraCost: 6_750, paidCost: 12_000, total: 18_750 });
    expect(calculateChildPricing(selected, 'year-3', true).total).toBe(17_000);
    expect(getEffectivePrice(makeActivity({ key: 'candidate' }), selected, 'year-3', [selected[0]])).toBe(6_750);
  });

  it('counts boosters in quota and excludes EAL from it', () => {
    const selected = [makeActivity({ kind: 'booster' }), makeActivity({ key: 'eal', kind: 'eal', quotaBased: false })];
    expect(calculateChildPricing(selected, 'year-3').freeCount).toBe(1);
    expect(calculateChildPricing(selected, 'year-3').total).toBe(0);
  });

  it('gives one ordinary club to a child with two academic boosters and counts repeated sessions once', () => {
    const math = makeActivity({ key: 'math', title: 'Maths Booster: Year 3', kind: 'booster' });
    const english = makeActivity({ key: 'english', title: 'English Booster: Year 3 - Session 1', kind: 'booster' });
    const english2 = { ...english, key: 'english2', title: 'English Booster: Year 3 - Session 2' };
    const club = makeActivity({ key: 'club' });
    const sport = makeActivity({ key: 'sport' });
    const price = calculateChildPricing([sport, club, math, english, english2], 'year-3');
    expect(price.prices.get('sport')).toBe(0);
    expect(price.prices.get('club')).toBe(6_750);
    expect(price.prices.get('english2')).toBe(0);
    expect(price.freeCount).toBe(3);
    expect(calculateChildPricing([club, sport, english, english2], 'year-3').total).toBe(6_750);
    const swimming = { ...math, title: 'Swim Booster: Years 1 to 6' };
    expect(calculateChildPricing([club, swimming, english], 'year-3').total).toBe(6_750);
  });

  it('uses Foundation list prices and keeps unknown fees outside the known subtotal', () => {
    const choices = [makeActivity({ key: 'a' }), makeActivity({ key: 'b' }), makeActivity({ key: 'c' }),
      makeActivity({ key: 'paid', quotaBased: false, feeThb: 5_200 }), makeActivity({ key: 'unknown', quotaBased: false, feeThb: null })];
    expect(calculateChildPricing(choices, 'reception')).toMatchObject({ total: 5_200, unknownFeeCount: 1, extraCount: 0 });
    expect(getEffectivePrice(choices[4], choices, 'reception', [])).toBeNull();
  });
});

function session(day: Session['day'], startMinutes: number, endMinutes: number): Session {
  const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { day, start: time(startMinutes), end: time(endMinutes), startMinutes, endMinutes };
}

function makeActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    key: 'activity', id: 'activity', sourceRow: 1, campus: 'chaofah', title: 'Art', section: '', group: '',
    kind: 'headstart', quotaBased: true, feeThb: 0, teacher: null, location: null, capacityMin: null,
    capacityMax: null, grades: ['year-3'], sessions: [monday], offCampus: false, invitationOnly: false,
    selectable: true, dataNote: null, ...overrides,
  };
}
