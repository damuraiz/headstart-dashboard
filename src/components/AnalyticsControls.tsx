import { useEffect, useState } from 'react';
import { translate } from '../i18n';
import {
  analyticsMeasurementId, readAnalyticsConsent, rememberAnalyticsConsent, startAnalytics, stopAnalytics, type AnalyticsConsent,
} from '../lib/analytics';
import type { Locale } from '../types';

const measurementId = analyticsMeasurementId(import.meta.env.VITE_GA_MEASUREMENT_ID, window.location.hostname);

export function AnalyticsControls({ locale }: { locale: Locale }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const [consent, setConsent] = useState(readAnalyticsConsent);
  const [open, setOpen] = useState(() => readAnalyticsConsent() === null);

  useEffect(() => {
    if (measurementId && consent === 'granted') startAnalytics(measurementId);
  }, [consent]);

  if (!measurementId) return null;

  function choose(value: AnalyticsConsent) {
    rememberAnalyticsConsent(value);
    setConsent(value);
    setOpen(false);
    if (measurementId && value === 'denied' && stopAnalytics(measurementId)) window.location.reload();
  }

  return <>
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{t('analyticsPreferences')}</button>
    {open && <section className="analytics-panel no-print" aria-labelledby="analytics-title" role="region">
      <strong id="analytics-title">{t('analyticsPreferences')}</strong>
      <p>{t('analyticsDescription')}</p>
      <div className="modal-actions">
        {consent && <button className="text-button" type="button" onClick={() => setOpen(false)}>{t('analyticsDismiss')}</button>}
        <button className="button button-outline" type="button" onClick={() => choose('denied')}>{t('analyticsDecline')}</button>
        <button className="button button-outline" type="button" onClick={() => choose('granted')}>{t('analyticsAllow')}</button>
      </div>
    </section>}
  </>;
}
