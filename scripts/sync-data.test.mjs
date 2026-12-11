import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  auditOverride, calculateCatalogDiff, classifyActivity, computeRevision, isSpreadsheetError, normalizeRows,
  parseCapacity, parseCsv, parseDays, parseFee, parseGrades, parseTime, SOURCES, syncCatalogue, validateSource,
} from './sync-data.mjs';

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
  assert.equal(parseTime('15:90 - 17:20'), null);
});

test('keeps unknown prices distinct from explicit free prices and leaves undated rows unavailable', () => {
  assert.equal(parseFee('0'), 0);
  assert.equal(parseFee('6,750 THB'), 6_750);
  for (const fee of ['', '#N/A', '-100', '100 per session', '5,000–6,000']) assert.equal(parseFee(fee), null);
  const result = normalizeRows([
    ['', '', 'HeadStart Fee Paid ECAs: Dance'],
    ['ABCDEF12', '', 'Dance: Year 3', '#N/A', '', '', 'Studio', '', '5 - 10'],
  ], { campus: 'chaofah' });
  assert.equal(result.activities[0].feeThb, null);
  assert.equal(result.activities[0].selectable, false);
  assert.ok(result.warnings.some((warning) => warning.issue === 'Missing or invalid price'));
});

test('rejects spreadsheet-date capacity values', () => {
  assert.deepEqual(parseCapacity('46,122'), { capacityMin: null, capacityMax: null });
  assert.deepEqual(parseCapacity('5 - 14'), { capacityMin: 5, capacityMax: 14 });
});

test('recognizes spreadsheet error tokens and skips broken required titles', () => {
  assert.equal(isSpreadsheetError('#N/A'), true);
  const result = normalizeRows([
    ['', '', 'HeadStart ECAs: Secondary Clubs'],
    ['ABCDEF12', '', '#REF!', '0', '#REF!', 'Monday', '#REF!', '15:30 - 16:20', '5 - 10'],
  ], { campus: 'chaofah' }, {});
  assert.equal(result.activities.length, 0);
  assert.deepEqual(result.invalidKeys, ['chaofah:ABCDEF12']);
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

test('uses stable content revisions and reports additions, removals and material field changes', () => {
  const first = { key: 'chaofah:A', sourceRow: 2, campus: 'chaofah', title: 'A', feeThb: 0, sessions: [], grades: [] };
  const second = { key: 'chaofah:B', sourceRow: 3, campus: 'chaofah', title: 'B', feeThb: 0, sessions: [], grades: [] };
  assert.equal(computeRevision([first, second]), computeRevision([{ ...second, sourceRow: 90 }, { ...first, sourceRow: 80 }]));
  const changed = { ...first, feeThb: 5_000 };
  const diff = calculateCatalogDiff([first, second], [changed, { ...second, key: 'cherngtalay:C', campus: 'cherngtalay' }]);
  assert.equal(diff.summary.added, 1);
  assert.equal(diff.summary.restored, 0);
  assert.equal(diff.summary.retired, 1);
  assert.equal(diff.summary.changed, 1);
  assert.equal(diff.summary.feeChanges, 1);
});

test('separates restored activities from genuinely new additions', () => {
  const retiredActivity = {
    key: 'chaofah:A', sourceRow: 2, campus: 'chaofah', title: 'Drama Club', kind: 'headstart', quotaBased: true,
    feeThb: 0, sessions: [], grades: ['year-7'], selectable: false,
  };
  const restoredActivity = {
    ...retiredActivity, sourceRow: 20, title: 'Drama VAPP', kind: 'vapp', quotaBased: false, selectable: true,
  };
  const diff = calculateCatalogDiff([], [restoredActivity], [{ activity: retiredActivity }]);
  assert.equal(diff.summary.added, 0);
  assert.equal(diff.summary.restored, 1);
  assert.equal(diff.restored[0].previousTitle, 'Drama Club');
  assert.deepEqual(diff.restored[0].fields.kind, { from: 'headstart', to: 'vapp' });
  assert.deepEqual(diff.restored[0].fields.quotaBased, { from: true, to: false });
});

test('flags an override when the school has repaired the underlying field', () => {
  const activity = { selectable: true, location: 'Room', capacityMin: 5, capacityMax: 12, sessions: [{ day: 'monday' }] };
  assert.match(auditOverride(activity, { selectable: false })[0], /complete activity/);
  assert.match(auditOverride(activity, { location: null })[0], /location/);
  assert.match(auditOverride(activity, { capacityMin: null })[0], /minimum capacity/);
});

function testSource(source) {
  return [
    ['', `Extra Curricular Activities at HeadStart ${source.heading} -Terms 2&3 (2026-2027)`],
    ['', '', 'Programme', 'Fees', 'Teacher / Coach', 'Day of the Week'],
    ['', '', 'HeadStart ECAs: Primary Clubs'],
    ['ABCDEF12', '', 'Art Club: Years 3 & 4', '0', 'Teacher', 'Monday', 'Art 1', '15:30 - 16:20', '5 - 16'],
  ];
}

test('requires the right campus, period, academic year and programme header', () => {
  const source = SOURCES[0];
  const rows = testSource(source);
  assert.equal(validateSource(rows, source), null);
  assert.match(validateSource(rows, SOURCES[1]), /campus/);
  assert.match(validateSource([['', rows[0][1].replace('Terms 2&3', 'Term 1')], ...rows.slice(1)], source), /Term 2 & 3/);
  assert.match(validateSource([['', rows[0][1].replace('2026-2027', '2025-2026')], ...rows.slice(1)], source), /academic year/);
  assert.match(validateSource(rows.slice(0, 1), source), /columns/);
});

test('check mode detects a new period without writing, and wrong-period imports are blocked', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'headstart-sync-check-'));
  try {
    await mkdir(path.join(root, 'scripts'), { recursive: true });
    await mkdir(path.join(root, 'src/data'), { recursive: true });
    await writeFile(path.join(root, 'scripts/data-overrides.json'), '{}\n');
    const previous = { meta: { generatedAt: 'old' }, activities: [], retiredActivities: [], changeHistory: [] };
    const previousText = `${JSON.stringify(previous, null, 2)}\n`;
    await writeFile(path.join(root, 'src/data/activities.generated.json'), previousText);
    await writeFile(path.join(root, 'src/data/sync-report.generated.json'), '{}\n');
    const fetchSource = async (source) => testSource(source);
    const result = await syncCatalogue({ check: true, root, fetchSource });
    assert.equal(result.written, false);
    assert.equal(result.report.activityCount, 2);
    assert.equal(result.report.newPeriod, true);
    assert.equal(result.snapshot.previousRevision, null);
    assert.deepEqual(result.snapshot.changeHistory, []);
    assert.equal(result.report.blockingErrorCount, 0);
    const blocked = await syncCatalogue({ root, fetchSource: async (source) => testSource(source).slice(1) });
    assert.equal(blocked.written, false);
    assert.equal(blocked.report.blockingErrorCount, 2);
    assert.equal(await readFile(path.join(root, 'src/data/activities.generated.json'), 'utf8'), previousText);
    assert.equal(await readFile(path.join(root, 'src/data/sync-report.generated.json'), 'utf8'), '{}\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('committed snapshot contains both campuses, unique IDs and an anomaly report', async () => {
  const snapshot = JSON.parse(await readFile(new URL('../src/data/activities.generated.json', import.meta.url), 'utf8'));
  const report = JSON.parse(await readFile(new URL('../src/data/sync-report.generated.json', import.meta.url), 'utf8'));
  const keys = snapshot.activities.map((activity) => activity.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(snapshot.activities.some((activity) => activity.campus === 'chaofah'));
  assert.ok(snapshot.activities.some((activity) => activity.campus === 'cherngtalay'));
  assert.ok(snapshot.activities.every((activity) => !/for parents|parents only/i.test(`${activity.group} ${activity.title}`)));
  assert.ok(snapshot.activities.every((activity) => !isSpreadsheetError(activity.title)));
  assert.equal(snapshot.meta.periodId, '2026-2027-term-2-3');
  const byId = new Map(snapshot.activities.map((activity) => [activity.key, activity]));
  const lamda = byId.get('chaofah:61BEA793');
  assert.deepEqual([lamda.kind, lamda.schoolPlacement, lamda.capacityMin, lamda.capacityMax], ['paid-headstart', 'reserved', 4, 10]);
  assert.equal(byId.get('chaofah:1C7AF354').kind, 'external');
  assert.equal(byId.get('cherngtalay:1F6B8C53').kind, 'external');
  assert.equal(byId.get('chaofah:A5D2F690').offCampus, true);
  assert.equal(byId.get('chaofah:34E8B17D').offCampus, true);
  assert.equal(byId.get('chaofah:6E15B4DC').feeThb, 9_500);
  const dance = byId.get('cherngtalay:C1B5B8D7');
  assert.equal(dance.feeThb, 15_000);
  assert.deepEqual(dance.sessions.map(({ day, location }) => [day, location]), [['monday', 'Dance 1 Studio'], ['thursday', 'Fitness Studio 1']]);
  assert.equal(byId.has('cherngtalay:9EC6393F'), false);
  assert.equal(byId.get('chaofah:F8FFFDDD').schoolPlacement, 'reserved');
  assert.equal(report.activityCount, snapshot.activities.length);
  assert.equal(report.periodId, snapshot.meta.periodId);
  assert.equal(report.blockingErrorCount, 0);
  assert.ok(report.warnings.some((issue) => issue.key === 'cherngtalay:FB31D96E'));
  const archive = JSON.parse(await readFile(new URL('../src/data/term1.generated.json', import.meta.url), 'utf8'));
  assert.equal(archive.meta.term, 'Term 1');
  assert.equal(archive.activities.find((activity) => activity.key === 'chaofah:6E15B4DC').feeThb, 6_000);
});
