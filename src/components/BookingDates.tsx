import { CalendarRange } from 'lucide-react';
import period from '../data/period.json';
import { numberLocales, translate } from '../i18n';
import { schoolSection } from '../lib/planner';
import type { ChildProfile, Locale } from '../types';

export const PARENT_PORTAL = 'https://headstart.engagehosted.com/';

export function formatSchoolDate(date: string, locale: Locale, withTime = false, withYear = false): string {
  return new Intl.DateTimeFormat(numberLocales[locale], {
    timeZone: period.timeZone, calendar: 'gregory', day: 'numeric', month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}),
  }).format(new Date(date));
}

export function BookingDates({ locale, children }: { locale: Locale; children: ChildProfile[] }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const chaofahSections = [...new Set(children.filter((child) => child.campus === 'chaofah').map((child) => schoolSection(child.grade)))];
  const sections = chaofahSections.length > 0 ? chaofahSections : (['foundation', 'primary', 'secondary'] as const);
  const formatWindow = (dates: string[]) => dates.map((date) => formatSchoolDate(date, locale, true)).join(' → ');

  return (
    <section className="dates-card" aria-label={t('bookingDates')}>
      <div className="date-icon"><CalendarRange size={25} /></div>
      <div className="booking-schedule">
        <p className="eyebrow">{t('bookingDates')}</p>
        <strong>Chaofah · {t('phuketTime')}</strong>
        <dl className="booking-rounds">
          {sections.map((section) => (
            <div key={section}><dt>{t(section)}</dt><dd>{formatWindow(period.chaofah.firstRound[section])}</dd></div>
          ))}
        </dl>
        <details>
          <summary>{t('bookingSecondRound')}</summary>
          <dl className="booking-rounds">
            {sections.map((section) => (
              <div key={section}><dt>{t(section)}</dt><dd>{formatWindow(period.chaofah.secondRound[section])}</dd></div>
            ))}
          </dl>
        </details>
        <p>{t('ecaStarts').replace('{date}', formatSchoolDate(period.chaofah.starts, locale, false, true))}</p>
        <p><a href={PARENT_PORTAL} target="_blank" rel="noreferrer">{t('cherngtalayDates')}</a></p>
      </div>
    </section>
  );
}
