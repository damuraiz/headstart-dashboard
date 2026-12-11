import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  window.dataLayer = undefined;
  document.querySelectorAll('script[src*="googletagmanager"]').forEach((script) => script.remove());
});

describe('optional analytics', () => {
  it('accepts a valid ID only on the canonical production host and remembers decisions', async () => {
    const { analyticsMeasurementId, readAnalyticsConsent, rememberAnalyticsConsent } = await import('./analytics');
    expect(analyticsMeasurementId('G-TEST123', 'headstart.dnx.team')).toBe('G-TEST123');
    expect(analyticsMeasurementId('G-TEST123', 'damuraiz.com')).toBeUndefined();
    expect(analyticsMeasurementId('invalid', 'headstart.dnx.team')).toBeUndefined();
    expect(readAnalyticsConsent()).toBeNull();
    rememberAnalyticsConsent('denied');
    expect(readAnalyticsConsent()).toBe('denied');
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
  });

  it('queues one canonical page view and disables collection when consent is revoked', async () => {
    const { startAnalytics, stopAnalytics } = await import('./analytics');
    startAnalytics('G-TEST123');
    startAnalytics('G-TEST123');
    expect(document.querySelectorAll('script[src*="googletagmanager"]')).toHaveLength(1);
    const view = window.dataLayer?.map((entry) => Array.from(entry as IArguments)).filter(([, event]) => event === 'page_view');
    expect(view).toEqual([['event', 'page_view', {
      send_to: 'G-TEST123', page_location: 'https://headstart.dnx.team/eca-picker/', page_title: 'HeadStart ECA Picker', page_referrer: '',
    }]]);
    expect(stopAnalytics('G-TEST123')).toBe(true);
    expect(window['ga-disable-G-TEST123']).toBe(true);
  });
});
