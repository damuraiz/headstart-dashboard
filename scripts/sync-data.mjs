import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import period from '../src/data/period.json' with { type: 'json' };
import sourceIssues from './term-23-source-issues.json' with { type: 'json' };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MATERIAL_CHANGE_FIELDS = ['title', 'kind', 'quotaBased', 'feeThb', 'sessions', 'grades', 'selectable', 'schoolPlacement'];
const SPREADSHEET_ERROR = /^#(?:N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!|SPILL!|CALC!)$/i;

export const SOURCES = [
  {
    campus: 'chaofah',
    heading: 'Chaofah City Campus',
    spreadsheetId: '1fCn7Ix9DcH__DThjLg-heijgCz9IuLCb0JewpBD9-jA',
    gid: '1925143036',
    sheetName: '2026-2027 Term 1_ChaoFah Live',
    url: 'https://docs.google.com/spreadsheets/d/1fCn7Ix9DcH__DThjLg-heijgCz9IuLCb0JewpBD9-jA/edit?gid=1925143036',
  },
  {
    campus: 'cherngtalay',
    heading: 'Cherngtalay Campus',
    spreadsheetId: '1fiztcCbTWEMfWOYjXKIrUpJKxUkdKQOnTZruN-nThAY',
    gid: '1925143036',
    sheetName: '2026-2027 Term 1_Cherngtalay Live',
    url: 'https://docs.google.com/spreadsheets/d/1fiztcCbTWEMfWOYjXKIrUpJKxUkdKQOnTZruN-nThAY/edit?gid=1925143036',
  },
];

const YEAR_GRADES = Array.from({ length: 13 }, (_, index) => `year-${index + 1}`);
const PRIMARY_GRADES = YEAR_GRADES.slice(0, 6);
const SECONDARY_GRADES = YEAR_GRADES.slice(6);
const FOUNDATION_GRADES = ['preschool', 'early-years', 'reception'];
const DAY_MAP = {
  mon: 'monday', monday: 'monday',
  tue: 'tuesday', tues: 'tuesday', tuesday: 'tuesday',
  wed: 'wednesday', wednesday: 'wednesday',
  thu: 'thursday', thur: 'thursday', thurs: 'thursday', thursday: 'thursday',
  fri: 'friday', friday: 'friday',
  sat: 'saturday', saturday: 'saturday',
};

const danceCompanySessions = [
  ['chaofah:0C91D72A', 'chaofah:A57E4FB3'],
  ['chaofah:72CE5A19', 'chaofah:FD6B38E4'],
  ['cherngtalay:C1B5B8D7', 'cherngtalay:9EC6393F'],
];

export function parseCsv(input) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(value);
      value = '';
    } else if (character === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (value || row.length) {
    row.push(value.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

export function parseGrades(title, section, campus) {
  const text = `${title} ${section}`.replace(/_/g, ' ').replace(/–|—/g, '-');
  const found = new Set();
  if (/\bpreschool\b/i.test(text)) found.add('preschool');
  if (/\bearly years?\b/i.test(text)) found.add('early-years');
  if (/\breception\b/i.test(text)) found.add('reception');

  const rangePattern = /years?\s*(\d{1,2})\s*(?:to|-)\s*(\d{1,2})/gi;
  for (const match of text.matchAll(rangePattern)) {
    const start = Math.max(1, Number(match[1]));
    const end = Math.min(13, Number(match[2]));
    for (let year = start; year <= end; year += 1) found.add(`year-${year}`);
  }

  const listPattern = /years?\s*(\d{1,2})(?:\s*(?:&|and|\/)\s*(\d{1,2}))?/gi;
  for (const match of text.matchAll(listPattern)) {
    const first = Number(match[1]);
    const second = match[2] ? Number(match[2]) : null;
    if (first >= 1 && first <= 13) found.add(`year-${first}`);
    if (second && second >= 1 && second <= 13) found.add(`year-${second}`);
  }

  if (found.size === 0) {
    if (/foundation/i.test(section)) FOUNDATION_GRADES.forEach((grade) => found.add(grade));
    else if (/primary/i.test(section)) PRIMARY_GRADES.forEach((grade) => found.add(grade));
    else if (/secondary/i.test(section)) {
      const available = campus === 'cherngtalay' ? SECONDARY_GRADES.slice(0, 3) : SECONDARY_GRADES;
      available.forEach((grade) => found.add(grade));
    }
  }

  return [...found];
}

export function parseDays(dayText) {
  const matches = String(dayText).toLowerCase().match(/monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat/g) ?? [];
  return [...new Set(matches.map((match) => DAY_MAP[match]))];
}

export function parseTime(timeText) {
  const match = String(timeText).replace(/–|—/g, '-').match(/(\d{1,2})[:.](\d{2})\s*-\s*(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  if (Number(match[1]) > 23 || Number(match[3]) > 23 || Number(match[2]) > 59 || Number(match[4]) > 59) return null;
  const startMinutes = Number(match[1]) * 60 + Number(match[2]);
  const endMinutes = Number(match[3]) * 60 + Number(match[4]);
  if (endMinutes <= startMinutes) return null;
  const format = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { start: format(startMinutes), end: format(endMinutes), startMinutes, endMinutes };
}

export function parseCapacity(value) {
  const text = String(value).trim();
  if (!text || /,/.test(text)) return { capacityMin: null, capacityMax: null };
  const values = text.match(/\d+/g)?.map(Number) ?? [];
  if (values.length === 0 || values.some((number) => number > 100)) return { capacityMin: null, capacityMax: null };
  if (values.length === 1) return { capacityMin: values[0], capacityMax: values[0] };
  return { capacityMin: values[0], capacityMax: values[1] };
}

export function isSpreadsheetError(value) {
  return SPREADSHEET_ERROR.test(String(value).trim());
}

export function parseFee(value) {
  const text = String(value ?? '').trim().replace(/\s*(?:THB|บาท)$/i, '').trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(text)) return null;
  const fee = Number(text.replace(/,/g, ''));
  return Number.isFinite(fee) ? fee : null;
}

export function validateSource(rows, source) {
  const heading = String(rows[0]?.[1] ?? '').replace(/[–—]/g, '-');
  if (!heading.includes(source.heading) || !/\bterms?\s*2\s*(?:&|and)\s*3\b/i.test(heading)
    || !heading.includes(period.academicYear.replace('–', '-'))) {
    return 'Expected the Term 2 & 3 heading for this campus and academic year';
  }
  if (!rows.some((row) => /^programme$/i.test(String(row[2]).trim()) && /day of the week/i.test(String(row[5])))) {
    return 'Missing the expected school catalogue columns';
  }
  return null;
}

function comparableActivity(activity) {
  const { sourceRow: _sourceRow, ...comparable } = activity;
  return comparable;
}

export function computeRevision(activities) {
  const canonical = [...activities]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map(comparableActivity);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function changedFields(previous, current) {
  const changes = {};
  const fields = new Set([...Object.keys(previous), ...Object.keys(current)]);
  fields.delete('sourceRow');
  for (const field of fields) {
    if (JSON.stringify(previous[field]) !== JSON.stringify(current[field])) {
      changes[field] = { from: previous[field] ?? null, to: current[field] ?? null };
    }
  }
  return changes;
}

export function calculateCatalogDiff(previousActivities, currentActivities, previousRetiredActivities = []) {
  const previousByKey = new Map(previousActivities.map((activity) => [activity.key, activity]));
  const retiredByKey = new Map(previousRetiredActivities.map((entry) => [entry.activity.key, entry.activity]));
  const currentByKey = new Map(currentActivities.map((activity) => [activity.key, activity]));
  const additions = currentActivities.filter((activity) => !previousByKey.has(activity.key));
  const added = additions.filter((activity) => !retiredByKey.has(activity.key));
  const restored = additions
    .filter((activity) => retiredByKey.has(activity.key))
    .map((activity) => ({
      key: activity.key,
      campus: activity.campus,
      title: activity.title,
      previousTitle: retiredByKey.get(activity.key).title,
      fields: changedFields(retiredByKey.get(activity.key), activity),
    }));
  const removed = previousActivities.filter((activity) => !currentByKey.has(activity.key));
  const changed = [];

  for (const activity of currentActivities) {
    const previous = previousByKey.get(activity.key);
    if (!previous) continue;
    const fields = changedFields(previous, activity);
    if (Object.keys(fields).length) changed.push({ key: activity.key, campus: activity.campus, title: activity.title, fields });
  }

  const materialChanges = [...changed, ...restored];
  const countField = (field) => materialChanges.filter((change) => field in change.fields).length;
  const byCampus = Object.fromEntries(SOURCES.map((source) => [source.campus, {
    added: added.filter((activity) => activity.campus === source.campus).length,
    restored: restored.filter((activity) => activity.campus === source.campus).length,
    retired: removed.filter((activity) => activity.campus === source.campus).length,
    changed: changed.filter((activity) => activity.campus === source.campus).length,
  }]));

  return {
    added,
    restored,
    removed,
    changed,
    byCampus,
    summary: {
      added: added.length,
      restored: restored.length,
      retired: removed.length,
      changed: changed.length,
      scheduleChanges: countField('sessions'),
      feeChanges: countField('feeThb'),
      gradeChanges: countField('grades'),
    },
  };
}

export function auditOverride(activity, override) {
  const issues = [];
  if (override.selectable === false && activity.selectable) issues.push('Override forces a complete activity to remain unavailable');
  if (override.location === null && activity.location !== null) issues.push('Override clears a location that is now present');
  if (override.capacityMin === null && activity.capacityMin !== null) issues.push('Override clears a minimum capacity that is now valid');
  if (override.capacityMax === null && activity.capacityMax !== null) issues.push('Override clears a maximum capacity that is now valid');
  if (Array.isArray(override.sessions) && override.sessions.length === 0 && activity.sessions.length) issues.push('Override clears a schedule that is now present');
  return issues;
}

export function classifyActivity(section, group, feeThb) {
  const text = `${section} ${group}`.toLowerCase();
  const sectionText = section.toLowerCase();
  if (text.includes('booster')) return { kind: 'booster', quotaBased: true };
  if (text.includes('vapp')) return { kind: 'vapp', quotaBased: false };
  if (text.includes('(aen)') || text.includes('additonal support')) return { kind: 'aen', quotaBased: false };
  if (text.includes('(eal)') || text.includes('english as an additional language')) return { kind: 'eal', quotaBased: false };
  if (/outside provider|external provider|off[- ]campus|off[- ]site/.test(text)) return { kind: 'external', quotaBased: false };
  if (sectionText.startsWith('headstart fee paid')) return { kind: 'paid-headstart', quotaBased: false };
  if (sectionText.startsWith('headstart academies')) return { kind: 'academy', quotaBased: false };
  if (sectionText.startsWith('headstart ecas')) return { kind: 'headstart', quotaBased: true };
  return { kind: feeThb === 0 ? 'headstart' : 'external', quotaBased: feeThb === 0 };
}

function classifySchoolPlacement(kind, title, section) {
  if (['booster', 'eal', 'aen', 'vapp'].includes(kind)) return kind;
  if (/^LAMDA\b|^LAMDA_|aerial hammock.*(?:intermediate|advanced)/i.test(title)) return 'reserved';
  if (kind === 'academy' && /head\s*stars|headstart dance company|\bHDC\b|\bCAPA\b/i.test(title)) return 'continued';
  if (kind === 'academy' || /invit(?:e|ation)|selected only|coach[- ]selected/i.test(`${section} ${title}`)) return 'invitation';
  return null;
}

export function normalizeRows(rows, source, overrides = {}) {
  let section = '';
  let group = '';
  const activities = [];
  const warnings = [];
  const blockingErrors = [];
  const invalidKeys = [];
  const seenOverrideKeys = new Set();
  const byKey = new Map();

  rows.forEach((row, index) => {
    const sourceRow = index + 1;
    const id = String(row[0] ?? '').trim();
    const groupCandidate = String(row[1] ?? '').trim();
    const title = String(row[2] ?? '').trim();

    if (!id && groupCandidate) group = groupCandidate;
    if (!id && title && !/^programme$/i.test(title)) section = title;
    if (!/^[0-9a-f]{8}$/i.test(id)) return;
    if (/fee paid activities for parents/i.test(`${section} ${group}`)) return;

    const key = `${source.campus}:${id}`;
    if (!title || isSpreadsheetError(title)) {
      invalidKeys.push(key);
      warnings.push({ key, sourceRow, issue: title ? `Spreadsheet error in required title: ${title}` : 'Missing required title' });
      return;
    }
    const feeThb = parseFee(row[3]);
    const dayText = String(row[5] ?? '').trim();
    const timeText = String(row[7] ?? '').trim();
    const parsedTime = parseTime(timeText);
    const sessions = parsedTime
      ? parseDays(dayText).map((day) => ({ day, ...parsedTime }))
      : [];
    const grades = parseGrades(title, section, source.campus);
    const classification = classifyActivity(section, group, feeThb);
    const schoolPlacement = classifySchoolPlacement(classification.kind, title, section);
    const capacity = parseCapacity(row[8]);

    let activity = {
      key,
      id,
      sourceRow,
      campus: source.campus,
      title: title.replace(/\s+/g, ' ').trim(),
      section: section.replace(/\s+/g, ' ').trim(),
      group: group.replace(/\s+/g, ' ').trim(),
      ...classification,
      feeThb,
      teacher: isSpreadsheetError(row[4]) ? null : String(row[4] ?? '').replace(/\s+/g, ' ').trim() || null,
      location: isSpreadsheetError(row[6]) ? null : String(row[6] ?? '').replace(/\s+/g, ' ').trim() || null,
      ...capacity,
      grades,
      sessions,
      offCampus: /off[- ]campus|off[- ]site/i.test(group),
      invitationOnly: schoolPlacement !== null,
      schoolPlacement,
      selectable: sessions.length > 0 && (grades.length > 0 || schoolPlacement === 'reserved'),
      dataNote: null,
    };

    if (overrides[key]) {
      seenOverrideKeys.add(key);
      blockingErrors.push(...auditOverride(activity, overrides[key]).map((issue) => ({ key, sourceRow, issue })));
      activity = { ...activity, ...overrides[key] };
    }
    if (!activity.sessions.length) warnings.push({ key, sourceRow, issue: 'Missing or invalid day/time' });
    if (!activity.grades.length) warnings.push({ key, sourceRow, issue: 'Could not determine eligible grades' });
    if (activity.feeThb === null) warnings.push({ key, sourceRow, issue: 'Missing or invalid price' });
    if (!activity.location) warnings.push({ key, sourceRow, issue: 'Missing location' });
    if (activity.capacityMin === null || activity.capacityMax === null) warnings.push({ key, sourceRow, issue: 'Missing or invalid capacity' });
    const existing = byKey.get(key);
    if (existing) {
      existing.grades = [...new Set([...existing.grades, ...activity.grades])];
      for (const session of activity.sessions) {
        if (!existing.sessions.some((candidate) => candidate.day === session.day && candidate.start === session.start && candidate.end === session.end)) {
          existing.sessions.push(session);
        }
      }
      existing.selectable = existing.selectable || activity.selectable;
      warnings.push({ key, sourceRow, issue: `Duplicate source row merged with row ${existing.sourceRow}` });
      return;
    }

    byKey.set(key, activity);
    activities.push(activity);
  });

  return { activities, warnings, blockingErrors, invalidKeys, seenOverrideKeys };
}

async function fetchRows(source) {
  const endpoint = `https://docs.google.com/spreadsheets/d/${source.spreadsheetId}/gviz/tq?tqx=out:csv&gid=${source.gid}&headers=0&range=A:I`;
  const response = await fetch(endpoint, { headers: { 'user-agent': 'headstart-eca-picker-data-sync/1.0' } });
  if (!response.ok) throw new Error(`Failed to fetch ${source.campus}: ${response.status} ${response.statusText}`);
  return parseCsv(await response.text());
}

function joinDanceCompanySessions(activities, warnings) {
  const byKey = new Map(activities.map((activity) => [activity.key, activity]));
  for (const [firstKey, secondKey] of danceCompanySessions) {
    const first = byKey.get(firstKey);
    const second = byKey.get(secondKey);
    if (!first || !second) continue;
    const groupName = (title) => title.replace(/\s*[-_]?\s*Session\s*[12]$/i, '');
    if (first.schoolPlacement !== 'continued' || second.schoolPlacement !== 'continued'
      || groupName(first.title) !== groupName(second.title) || second.feeThb !== 0
      || JSON.stringify(first.grades) !== JSON.stringify(second.grades)
      || !first.sessions.length || !second.sessions.length) {
      warnings.push({ key: firstKey, sourceRow: first.sourceRow, issue: 'Check whether the Dance Company sessions can still be combined' });
      continue;
    }
    const sessions = [first, second].flatMap((activity) => activity.sessions.map((session) => ({ ...session, location: activity.location })));
    byKey.set(firstKey, { ...first, title: groupName(first.title), sessions });
    byKey.delete(secondKey);
  }
  return [...byKey.values()];
}

function publicChanges(diff) {
  const added = diff.added.map((activity) => ({
    key: activity.key, campus: activity.campus, title: activity.title, type: 'added', fields: {},
  }));
  const retired = diff.removed.map((activity) => ({
    key: activity.key, campus: activity.campus, title: activity.title, type: 'retired', fields: {},
  }));
  const restored = diff.restored.map((change) => ({
    ...change,
    type: 'restored',
    fields: Object.fromEntries(Object.entries(change.fields).filter(([field]) => MATERIAL_CHANGE_FIELDS.includes(field))),
  }));
  const changed = diff.changed
    .map((change) => ({
      ...change,
      type: 'changed',
      fields: Object.fromEntries(Object.entries(change.fields).filter(([field]) => MATERIAL_CHANGE_FIELDS.includes(field))),
    }))
    .filter((change) => Object.keys(change.fields).length);
  return [...added, ...restored, ...retired, ...changed];
}

function buildRetiredActivities(previous, currentActivities, invalidKeys, generatedAt, revision) {
  const currentKeys = new Set(currentActivities.map((activity) => activity.key));
  const invalid = new Set(invalidKeys);
  const retired = new Map();

  for (const entry of previous.retiredActivities ?? []) {
    if (!currentKeys.has(entry.activity.key)) retired.set(entry.activity.key, entry);
  }
  for (const activity of previous.activities ?? []) {
    if (currentKeys.has(activity.key)) continue;
    retired.set(activity.key, {
      activity: { ...activity, selectable: false },
      retiredAt: generatedAt,
      retiredRevision: revision,
      reason: invalid.has(activity.key) ? 'invalid-source' : 'removed',
    });
  }
  return [...retired.values()].sort((left, right) => left.activity.key.localeCompare(right.activity.key));
}

export async function syncCatalogue({ check = false, root = ROOT, fetchSource = fetchRows } = {}) {
  const snapshotPath = path.join(root, 'src/data/activities.generated.json');
  const reportPath = path.join(root, 'src/data/sync-report.generated.json');
  const overrides = JSON.parse(await readFile(path.join(root, 'scripts/data-overrides.json'), 'utf8'));
  const previous = JSON.parse(await readFile(snapshotPath, 'utf8'));
  const results = await Promise.all(SOURCES.map(async (source) => ({ source, rows: await fetchSource(source) })));
  const rowsActivities = [];
  const warnings = [];
  const blockingErrors = [];
  const invalidKeys = [];
  const seenOverrideKeys = new Set();
  const sourceRows = {};

  for (const { source, rows } of results) {
    sourceRows[source.campus] = rows.length;
    const sourceProblem = validateSource(rows, source);
    if (sourceProblem) {
      blockingErrors.push({ key: source.campus, sourceRow: 1, issue: sourceProblem });
      continue;
    }
    const normalized = normalizeRows(rows, source, overrides);
    if (normalized.activities.length === 0) {
      blockingErrors.push({ key: source.campus, sourceRow: null, issue: 'No valid activities in the school source' });
    }
    rowsActivities.push(...normalized.activities);
    warnings.push(...normalized.warnings);
    blockingErrors.push(...normalized.blockingErrors);
    invalidKeys.push(...normalized.invalidKeys);
    normalized.seenOverrideKeys.forEach((key) => seenOverrideKeys.add(key));
    // The public export omits filtered error rows. These observations come from the published sheet itself.
    const liveKeys = new Set(normalized.activities.map((activity) => activity.key));
    for (const issue of sourceIssues[source.campus] ?? []) {
      const key = `${source.campus}:${issue.id}`;
      if (liveKeys.has(key) || normalized.invalidKeys.includes(key)) continue;
      invalidKeys.push(key);
      warnings.push({ key, sourceRow: issue.sourceRow, issue: `Spreadsheet title error observed 2026-12-11; row absent from public CSV: ${issue.error}` });
    }
  }

  for (const key of Object.keys(overrides)) {
    if (!seenOverrideKeys.has(key)) blockingErrors.push({ key, sourceRow: null, issue: 'Override target is missing from the current school source' });
  }

  const generatedAt = new Date().toISOString();
  const activities = joinDanceCompanySessions(rowsActivities, warnings);
  const newPeriod = previous.meta?.periodId !== period.id;
  const previousRevision = previous.revision ?? computeRevision(previous.activities ?? []);
  const revision = computeRevision(activities);
  const diff = calculateCatalogDiff(previous.activities ?? [], activities, previous.retiredActivities ?? []);
  const retiredActivities = newPeriod ? [] : buildRetiredActivities(previous, activities, invalidKeys, generatedAt, revision);
  const hasChanges = newPeriod || revision !== previousRevision;
  const changeHistory = newPeriod ? [] : hasChanges
    ? [...(previous.changeHistory ?? []), {
      fromRevision: previousRevision,
      toRevision: revision,
      generatedAt,
      changes: publicChanges(diff),
    }]
    : (previous.changeHistory ?? []);

  const snapshot = {
    revision,
    previousRevision: newPeriod ? null : hasChanges ? previousRevision : (previous.previousRevision ?? null),
    changeSummary: hasChanges ? diff.summary : (previous.changeSummary ?? diff.summary),
    retiredActivities,
    changeHistory,
    meta: {
      academicYear: period.academicYear,
      term: period.term,
      periodId: period.id,
      generatedAt,
      sources: SOURCES.map(({ campus, spreadsheetId, sheetName, url }) => ({ campus, spreadsheetId, sheetName, url })),
      sourceRows,
    },
    activities,
  };

  const report = {
    generatedAt,
    periodId: period.id,
    newPeriod,
    mode: check ? 'check' : 'write',
    revision,
    previousRevision,
    hasChanges,
    activityCount: activities.length,
    retiredActivityCount: retiredActivities.length,
    byCampus: Object.fromEntries(SOURCES.map((source) => [source.campus, activities.filter((item) => item.campus === source.campus).length])),
    warningCount: warnings.length,
    warnings,
    blockingErrorCount: blockingErrors.length,
    blockingErrors,
    changes: {
      summary: diff.summary,
      byCampus: diff.byCampus,
      added: diff.added.map((activity) => ({ key: activity.key, campus: activity.campus, title: activity.title })),
      restored: diff.restored,
      retired: diff.removed.map((activity) => ({ key: activity.key, campus: activity.campus, title: activity.title })),
      changed: diff.changed,
    },
  };

  if (!check && !blockingErrors.length && hasChanges) {
    await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  }

  return { snapshot, report, hasChanges, written: !check && !blockingErrors.length && hasChanges };
}

async function main() {
  const check = process.argv.includes('--check');
  const result = await syncCatalogue({ check });
  const { report } = result;
  console.log(`${check ? 'Checked' : result.written ? 'Synced' : 'Unchanged'} ${report.activityCount} active and ${report.retiredActivityCount} retired activities (${report.warningCount} warnings).`);
  console.log(`Changes: +${report.changes.summary.added}, restored ${report.changes.summary.restored}, -${report.changes.summary.retired}, ~${report.changes.summary.changed}; schedules ${report.changes.summary.scheduleChanges}, fees ${report.changes.summary.feeChanges}, grades ${report.changes.summary.gradeChanges}.`);
  if (report.blockingErrorCount) {
    for (const error of report.blockingErrors) console.error(`BLOCKED ${error.key}: ${error.issue}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
