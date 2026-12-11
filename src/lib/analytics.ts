export type AnalyticsConsent = 'granted' | 'denied';

export const ANALYTICS_STORAGE_KEY = 'headstart-eca-analytics:v1';
const productionHost = 'headstart.dnx.team';
const canonicalPage = 'https://headstart.dnx.team/eca-picker/';
const cookiePrefix = 'headstart_eca';

declare global {
  interface Window {
    dataLayer?: unknown[];
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}
let startedId: string | undefined;

export function analyticsMeasurementId(value: string | undefined, hostname: string): string | undefined {
  return hostname === productionHost && value && /^G-[A-Z0-9]+$/.test(value) ? value : undefined;
}

export function readAnalyticsConsent(): AnalyticsConsent | null {
  try {
    const decision = localStorage.getItem(ANALYTICS_STORAGE_KEY);
    return decision === 'granted' || decision === 'denied' ? decision : null;
  } catch {
    return null;
  }
}

export function rememberAnalyticsConsent(consent: AnalyticsConsent): void {
  try { localStorage.setItem(ANALYTICS_STORAGE_KEY, consent); } catch { /* Consent stays in memory for this visit. */ }
}

export function startAnalytics(measurementId: string): void {
  if (startedId === measurementId) return;
  startedId = measurementId;
  window[`ga-disable-${measurementId}`] = false;
  const queue = window.dataLayer ??= [];
  function gtag(..._args: unknown[]) { queue.push(arguments); }
  gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('consent', 'update', { analytics_storage: 'granted' });
  gtag('js', new Date());
  gtag('config', measurementId, {
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
    page_location: canonicalPage, page_title: 'HeadStart ECA Picker', page_referrer: '',
    cookie_domain: 'none', cookie_path: '/eca-picker/', cookie_prefix: cookiePrefix, cookie_flags: 'SameSite=Lax;Secure',
  });
  gtag('event', 'page_view', { send_to: measurementId, page_location: canonicalPage, page_title: 'HeadStart ECA Picker', page_referrer: '' });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  script.referrerPolicy = 'no-referrer';
  document.head.append(script);
}

export function stopAnalytics(measurementId: string): boolean {
  window[`ga-disable-${measurementId}`] = true;
  for (const entry of document.cookie.split(';')) {
    const name = entry.trim().split('=')[0];
    if (name.startsWith(`${cookiePrefix}_`)) document.cookie = `${name}=; Max-Age=0; Path=/eca-picker/; Secure; SameSite=Lax`;
  }
  return startedId === measurementId;
}
