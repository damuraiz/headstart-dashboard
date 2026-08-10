import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SOURCES = [
  {
    campus: 'chaofah',
    spreadsheetId: '1fCn7Ix9DcH__DThjLg-heijgCz9IuLCb0JewpBD9-jA',
    gid: '1925143036',
    sheetName: '2026-2027 Term 1_ChaoFah Live',
    rowLimit: 399,
    url: 'https://docs.google.com/spreadsheets/d/1fCn7Ix9DcH__DThjLg-heijgCz9IuLCb0JewpBD9-jA/edit?gid=1925143036',
  },
  {
    campus: 'cherngtalay',
    spreadsheetId: '1fiztcCbTWEMfWOYjXKIrUpJKxUkdKQOnTZruN-nThAY',
    gid: '1925143036',
    sheetName: '2026-2027 Term 1_Cherngtalay Live',
    rowLimit: 342,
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

export function classifyActivity(section, group, feeThb) {
  const text = `${section} ${group}`.toLowerCase();
  const sectionText = section.toLowerCase();
  if (text.includes('booster')) return { kind: 'booster', quotaBased: true };
  if (text.includes('vapp')) return { kind: 'vapp', quotaBased: false };
  if (text.includes('(aen)') || text.includes('additonal support')) return { kind: 'aen', quotaBased: false };
  if (text.includes('(eal)') || text.includes('english as an additional language')) return { kind: 'eal', quotaBased: false };
  if (text.includes('outside provider') || text.includes('off-campus')) return { kind: 'external', quotaBased: false };
  if (sectionText.startsWith('headstart fee paid')) return { kind: 'paid-headstart', quotaBased: false };
  if (sectionText.startsWith('headstart academies')) return { kind: 'academy', quotaBased: false };
  if (sectionText.startsWith('headstart ecas')) return { kind: 'headstart', quotaBased: true };
  return { kind: feeThb > 0 ? 'external' : 'headstart', quotaBased: feeThb === 0 };
}

export function normalizeRows(rows, source, overrides = {}) {
  let section = '';
  let group = '';
  const activities = [];
  const warnings = [];
  const byKey = new Map();

  rows.forEach((row, index) => {
    const sourceRow = index + 1;
    const id = String(row[0] ?? '').trim();
    const groupCandidate = String(row[1] ?? '').trim();
    const title = String(row[2] ?? '').trim();

    if (!id && groupCandidate) group = groupCandidate;
    if (!id && title && !/^programme$/i.test(title)) section = title;
    if (!/^[0-9a-f]{8}$/i.test(id) || !title) return;
    if (/fee paid activities for parents/i.test(`${section} ${group}`)) return;

    const key = `${source.campus}:${id}`;
    const feeThb = Number(String(row[3] ?? '').replace(/[^\d.]/g, '')) || 0;
    const dayText = String(row[5] ?? '').trim();
    const timeText = String(row[7] ?? '').trim();
    const parsedTime = parseTime(timeText);
    const sessions = parsedTime
      ? parseDays(dayText).map((day) => ({ day, ...parsedTime }))
      : [];
    const grades = parseGrades(title, section, source.campus);
    const classification = classifyActivity(section, group, feeThb);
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
      teacher: String(row[4] ?? '').replace(/\s+/g, ' ').trim() || null,
      location: String(row[6] ?? '').replace(/\s+/g, ' ').trim() || null,
      ...capacity,
      grades,
      sessions,
      offCampus: /off-campus/i.test(group),
      invitationOnly: /invitation|selected only|coach-selected/i.test(`${section} ${title}`),
      selectable: sessions.length > 0 && grades.length > 0,
      dataNote: null,
    };

    if (overrides[key]) activity = { ...activity, ...overrides[key] };
    if (!activity.sessions.length) warnings.push({ key, sourceRow, issue: 'Missing or invalid day/time' });
    if (!activity.grades.length) warnings.push({ key, sourceRow, issue: 'Could not determine eligible grades' });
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

  return { activities, warnings };
}

async function fetchRows(source) {
  const endpoint = `https://docs.google.com/spreadsheets/d/${source.spreadsheetId}/gviz/tq?tqx=out:csv&gid=${source.gid}`;
  const response = await fetch(endpoint, { headers: { 'user-agent': 'headstart-eca-picker-data-sync/1.0' } });
  if (!response.ok) throw new Error(`Failed to fetch ${source.campus}: ${response.status} ${response.statusText}`);
  return parseCsv(await response.text());
}

async function main() {
  const overrides = JSON.parse(await readFile(path.join(ROOT, 'scripts/data-overrides.json'), 'utf8'));
  const results = await Promise.all(SOURCES.map(async (source) => ({ source, rows: await fetchRows(source) })));
  const activities = [];
  const warnings = [];
  const sourceRows = {};

  for (const { source, rows } of results) {
    sourceRows[source.campus] = rows.length;
    const normalized = normalizeRows(rows, source, overrides);
    activities.push(...normalized.activities);
    warnings.push(...normalized.warnings);
  }

  const snapshot = {
    meta: {
      academicYear: '2026–2027',
      term: 'Term 1',
      generatedAt: new Date().toISOString(),
      sources: SOURCES.map(({ campus, spreadsheetId, sheetName, url }) => ({ campus, spreadsheetId, sheetName, url })),
      sourceRows,
    },
    activities,
  };

  const report = {
    generatedAt: snapshot.meta.generatedAt,
    activityCount: activities.length,
    byCampus: Object.fromEntries(SOURCES.map((source) => [source.campus, activities.filter((item) => item.campus === source.campus).length])),
    warningCount: warnings.length,
    warnings,
  };

  await writeFile(path.join(ROOT, 'src/data/activities.generated.json'), `${JSON.stringify(snapshot, null, 2)}\n`);
  await writeFile(path.join(ROOT, 'src/data/sync-report.generated.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Synced ${activities.length} child activities (${warnings.length} warnings).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
