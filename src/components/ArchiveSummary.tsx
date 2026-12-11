import term1Json from '../data/term1.generated.json';
import { translate } from '../i18n';
import { buildReviewIssues } from '../lib/catalog-review';
import type { CatalogSnapshot, ChildProfile, Locale } from '../types';
import { Summary } from './Summary';

const term1 = term1Json as CatalogSnapshot;
const activities = new Map(term1.activities.map((activity) => [activity.key, activity]));
const retired = new Map(term1.retiredActivities.map((entry) => [entry.activity.key, entry]));

export default function ArchiveSummary({ children, locale }: { children: ChildProfile[]; locale: Locale }) {
  return <Summary
    archived
    locale={locale}
    periodLabel={translate(locale, 'archivePeriod').replace('{year}', term1.meta.academicYear)}
    children={children}
    activitiesById={activities}
    reviewIssuesByChild={new Map(children.map((child) => [child.id, buildReviewIssues(child, activities, retired, new Map())]))}
  />;
}
