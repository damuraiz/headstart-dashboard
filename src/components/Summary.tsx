import { CalendarDays, MapPin } from 'lucide-react';
import { translate, type TranslationKey } from '../i18n';
import { getActiveSelections, type ReviewIssue } from '../lib/catalog-review';
import { calculateChildPricing, formatGrade, isSchoolConfirmed, schoolSection } from '../lib/planner';
import type { Activity, ChildProfile, Locale, Weekday } from '../types';
import { activityLocation, formatThb } from './ActivityCard';
import { SelectionReview } from './SelectionReview';

interface SummaryProps {
  locale: Locale;
  children: ChildProfile[];
  activitiesById: Map<string, Activity>;
  periodLabel: string;
  archived?: boolean;
  onPlan?: (childId: string) => void;
  reviewIssuesByChild: Map<string, ReviewIssue[]>;
  onRemoveSelection?: (childId: string, activityId: string) => void;
  onFindReplacement?: (childId: string, day: Weekday | null) => void;
  onMarkReviewed?: () => void;
}

export function Summary({
  locale, children, activitiesById, periodLabel, archived = false, onPlan, reviewIssuesByChild, onRemoveSelection, onFindReplacement, onMarkReviewed,
}: SummaryProps) {
  const t = (key: TranslationKey) => translate(locale, key);
  const plans = children.map((child) => {
    const selected = getActiveSelections(child, activitiesById);
    return { child, selected, pricing: calculateChildPricing(selected, child.grade, archived) };
  });
  const total = plans.reduce((sum, { pricing }) => sum + pricing.total, 0);
  const hasUnknownFee = plans.some(({ pricing }) => pricing.unknownFeeCount > 0);

  return (
    <section className="summary-sheet" aria-labelledby="summary-title">
      <div className="section-heading summary-heading">
        <div>
          <p className="eyebrow">{periodLabel}</p>
          <h2 id="summary-title">{t(archived ? 'term1Archive' : 'summary')}</h2>
        </div>
        <div className="family-total"><span>{t(hasUnknownFee ? 'knownTotal' : 'total')}</span><strong>{formatThb(total, locale)}</strong></div>
      </div>

      <div className="summary-children">
        {plans.map(({ child, selected, pricing }, index) => {
          const reviewIssues = reviewIssuesByChild.get(child.id) ?? [];
          return (
            <article className="summary-child" key={child.id}>
              <div className="summary-child-heading">
                <div className="child-index">{index + 1}</div>
                <div><h3>{child.nickname || t('unnamedChild')}</h3><p>{child.campus === 'chaofah' ? 'Chaofah City' : 'Cherngtalay'} · {formatGrade(child.grade)}</p></div>
                <strong>{formatThb(pricing.total, locale)}</strong>
              </div>
              <SelectionReview
                locale={locale}
                issues={reviewIssues}
                onRemove={onRemoveSelection && ((activityId) => onRemoveSelection(child.id, activityId))}
                onFindReplacement={onFindReplacement && ((day) => onFindReplacement(child.id, day))}
                onMarkReviewed={onMarkReviewed}
              />
              {selected.length ? (
                <div className="summary-activity-list">
                  {selected.map((activity) => (
                    <div className="summary-activity" key={activity.key}>
                      <div><strong>{activity.title}</strong><span><CalendarDays size={14} />{activity.sessions.map((session) => `${t(session.day)} ${session.start}–${session.end}`).join(' · ')}</span></div>
                      <div>
                        <span><MapPin size={14} />{activityLocation(activity, locale)}</span>
                        {isSchoolConfirmed(child, activity.key) && <span>{t('schoolConfirmed')}</span>}
                        {pricing.prices.get(activity.key) === null && <span>{t('feeTbc')}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="empty-inline">{t('noSelection')}</p>}
              <div className="price-breakdown">
                {(archived || schoolSection(child.grade) !== 'foundation') && <span>{pricing.freeCount} {t('freeAllowance')}</span>}
                {pricing.extraCount > 0 && <span>{t('extra')}: {formatThb(pricing.extraCost, locale)}</span>}
                {pricing.paidCost > 0 && <span>{t('paidActivities')}: {formatThb(pricing.paidCost, locale)}</span>}
                {pricing.unknownFeeCount > 0 && <span>{t('feeTbc')} · {pricing.unknownFeeCount}</span>}
                {onPlan && <button className="text-button no-print" type="button" onClick={() => onPlan(child.id)}>{t('openPlanner')}</button>}
              </div>
            </article>
          );
        })}
      </div>
      <p className="summary-disclaimer">{t(archived ? 'archiveNote' : 'bookingOnly')}</p>
    </section>
  );
}
