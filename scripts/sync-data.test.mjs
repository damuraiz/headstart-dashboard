import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { classifyActivity, normalizeRows, parseCapacity, parseCsv, parseDays, parseGrades, parseTime } from './sync-data.mjs';

test('parseCsv handles commas, quotes and new lines', () => {
  assert.deepEqual(parseCsv('A,B\n"Hello, world","A ""quote"""\n'), [
    ['A', 'B'],
    ['Hello, world', 'A "quote"'],
  ]);
});

test('parses grade ranges and foundation labels', () => {
  assert.deepEqual(parseGrades('Science Club: Years 3 to 6', '', 'chaofah'), ['year-3', 'year-4', 'year-5', 'year-6']);
  assert.deepEqual(parseGrades('Thai First Language: Early Years', '', 'chaofah'), ['early-years']);
});

test('parses repeated days and normalizes times', () => {
  assert.deepEqual(parseDays('Mon / Wed / Fri / Sat'), ['monday', 'wednesday', 'friday', 'saturday']);
  assert.deepEqual(parseTime('15.30 – 16.20'), { start: '15:30', end: '16:20', startMinutes: 930, endMinutes: 980 });
});

test('rejects spreadsheet-date capacity values', () => {
  assert.deepEqual(parseCapacity('46,122'), { capacityMin: null, capacityMax: null });
  assert.deepEqual(parseCapacity('5 - 14'), { capacityMin: 5, capacityMax: 14 });
});

test('classifies quota and special activities', () => {
  assert.deepEqual(classifyActivity('HeadStart ECAs: Primary Boosters', '', 0), { kind: 'booster', quotaBased: true });
  assert.deepEqual(classifyActivity('(VAPPs) Very Able Pupil Programmes', '', 0), { kind: 'vapp', quotaBased: false });
});

test('uses school sections rather than academy words inside provider names', () => {
  assert.deepEqual(
    classifyActivity('HeadStart Fee Paid ECAs: LAMDA (London Academy of Music and Dramatic Arts)', '', 6_500),
    { kind: 'paid-headstart', quotaBased: false },
  );
  assert.deepEqual(
    classifyActivity('HeadStart Academies for Primary Pupils', 'Extension Programmes', 0),
    { kind: 'academy', quotaBased: false },
  );
  assert.deepEqual(
    classifyActivity('Jiu-Jitsu with Phuket Grappling Academy', 'Fee Paid ECAs with Outside Providers', 4_500),
    { kind: 'external', quotaBased: false },
  );
});

test('normalizes one source row and excludes parent activities', () => {
  const source = { campus: 'chaofah' };
  const rows = [
    ['', 'HeadStart ECAs for Primary'],
    ['', '', 'HeadStart ECAs: Primary Clubs'],
    ['ABCDEF12', '', 'Art Club: Years 3 & 4', '0', 'Teacher', 'Monday', 'Art 1', '15:30 - 16:20', '5 - 16'],
    ['', 'Fee Paid Activities for Parents'],
    ['ABCDEF13', '', 'Thai for Parents', '4,500', 'Teacher', 'Tuesday', 'Cafe', '16:30 - 17:20', '4 - 8'],
  ];
  const result = normalizeRows(rows, source, {});
  assert.equal(result.activities.length, 1);
  assert.equal(result.activities[0].quotaBased, true);
  assert.equal(result.activities[0].sessions[0].day, 'monday');
});

test('merges duplicate school IDs across primary and secondary sections', () => {
  const source = { campus: 'chaofah' };
  const rows = [
    ['', '', 'HeadStart ECAs: Primary Clubs'],
    ['ABCDEF12', '', 'Calligraphy: Years 3 to 7', '0', 'Teacher', 'Friday', 'Room', '15:10 - 16:00', '5 - 12'],
    ['', '', 'HeadStart ECAs: Secondary Clubs'],
    ['ABCDEF12', '', 'Calligraphy: Years 3 to 7', '0', 'Teacher', 'Friday', 'Room', '15:10 - 16:00', '5 - 12'],
  ];
  const result = normalizeRows(rows, source, {});
  assert.equal(result.activities.length, 1);
  assert.deepEqual(result.activities[0].grades, ['year-3', 'year-4', 'year-5', 'year-6', 'year-7']);
  assert.match(result.warnings.at(-1).issue, /Duplicate source row merged/);
});

test('committed snapshot contains both campuses, unique IDs and an anomaly report', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../src/data/activities.generated.json', import.meta.url), 'utf8'));
  const report = JSON.parse(await readFile(new URL('../src/data/sync-report.generated.json', import.meta.url), 'utf8'));
  const keys = snapshot.activities.map((activity) => activity.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(snapshot.activities.some((activity) => activity.campus === 'chaofah'));
  assert.ok(snapshot.activities.some((activity) => activity.campus === 'cherngtalay'));
  assert.ok(snapshot.activities.every((activity) => !/for parents|parents only/i.test(`${activity.group} ${activity.title}`)));
  assert.equal(report.activityCount, snapshot.activities.length);
  assert.ok(Array.isArray(report.warnings));
});
