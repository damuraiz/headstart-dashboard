import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, CheckCircle2, ChevronRight, CircleDollarSign, Download, ExternalLink,
  Filter, Heart, LockKeyhole, Menu, Pencil, Plus, Printer, RefreshCw, Search, Share2, Trash2, UsersRound,
} from 'lucide-react';
import catalogJson from './data/activities.generated.json';
import period from './data/period.json';
import { ActivityCard, formatThb } from './components/ActivityCard';
import { AnalyticsControls } from './components/AnalyticsControls';
import { BookingDates, formatSchoolDate, PARENT_PORTAL } from './components/BookingDates';
import { ChildEditor } from './components/ChildEditor';
import { SelectionReview } from './components/SelectionReview';
import { Summary } from './components/Summary';
import { languageNames, numberLocales, translate, type TranslationKey } from './i18n';
import { buildReviewIssues, getActiveSelections, getMaterialChangesSince } from './lib/catalog-review';
import {
  activityMatchesCategory, activityMatchesTime, activityOccursOn, calculateChildPricing, formatGrade,
  getConflicts, getEffectivePrice, isEligibleForChild, isSchoolConfirmed, schoolSection, sortActivitiesForDay,
} from './lib/planner';
import { clearState, loadState, removePreviousChild, saveState } from './lib/storage';
import {
  otherWorldLocales, primaryLocales, weekdays, type Activity, type CatalogSnapshot, type CategoryFilter, type ChildProfile,
  type Locale, type PlannerState, type TimeFilter, type Weekday,
} from './types';
import './styles.css';

const catalog = catalogJson as CatalogSnapshot;
const APP_URL = 'https://headstart.dnx.team/eca-picker/';
const activitiesById = new Map(catalog.activities.map((activity) => [activity.key, activity]));
const retiredById = new Map(catalog.retiredActivities.map((entry) => [entry.activity.key, entry]));
const ArchiveSummary = lazy(() => import('./components/ArchiveSummary'));
const languageFlags: Record<Locale, string> = {
  en: '🇬🇧', ru: '🇷🇺', zh: '🇨🇳', fr: '🇫🇷', th: '🇹🇭', es: '🇪🇸', de: '🇩🇪',
  tlh: '⚔️', qya: '🍃', pirate: '🏴‍☠️', la: '🏛️', hv: '🐉',
};

type View = 'children' | 'planner' | 'summary' | 'archive';
type SelectionPrompt = { childId: string; target: Activity; conflicts: Activity[]; school: boolean };

export default function App() {
  const [state, setState] = useState<PlannerState>(() => loadState(catalog.revision));
  const [view, setView] = useState<View>('children');
  const [editingChild, setEditingChild] = useState<ChildProfile | null | undefined>();
  const [selectionPrompt, setSelectionPrompt] = useState<SelectionPrompt | null>(null);
  const [day, setDay] = useState<Weekday | 'all'>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [time, setTime] = useState<TimeFilter>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const summaryRef = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<number>();

  const locale = state.locale;
  const t = (key: TranslationKey) => translate(locale, key);
  const changesById = useMemo(() => getMaterialChangesSince(catalog, state.catalogRevision), [state.catalogRevision]);
  const reviewIssuesByChild = useMemo(() => new Map(state.children.map((child) => [
    child.id, buildReviewIssues(child, activitiesById, retiredById, changesById),
  ])), [changesById, state.children]);
  const activeChild = state.children.find((child) => child.id === state.activeChildId) ?? state.children[0] ?? null;

  useEffect(() => {
    saveState(state);
    document.documentElement.lang = locale;
  }, [state, locale]);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  const eligibleActivities = useMemo(() => {
    if (!activeChild) return [];
    const query = search.trim().toLocaleLowerCase(numberLocales[locale]);
    return catalog.activities.filter((activity) => {
      if (!isEligibleForChild(activity, activeChild, category === 'schoolAssignments' || Boolean(query))) return false;
      if (!activityMatchesCategory(activity, category) || !activityMatchesTime(activity, time) || !activityOccursOn(activity, day)) return false;
      if (!query) return true;
      return [activity.title, activity.teacher, activity.location, activity.section]
        .some((value) => value?.toLocaleLowerCase(numberLocales[locale]).includes(query));
    });
  }, [activeChild, category, day, locale, search, time]);

  const selectedActivities = activeChild ? getActiveSelections(activeChild, activitiesById) : [];
  const activeReviewIssues = activeChild ? reviewIssuesByChild.get(activeChild.id) ?? [] : [];
  const activePricing = activeChild ? calculateChildPricing(selectedActivities, activeChild.grade) : null;

  function updateState(update: (current: PlannerState) => PlannerState) {
    setState((current) => update(current));
  }

  function saveChild(child: ChildProfile) {
    const nextChild = child;
    updateState((current) => {
      const exists = current.children.some((item) => item.id === nextChild.id);
      return {
        ...current,
        children: exists ? current.children.map((item) => item.id === nextChild.id ? nextChild : item) : [...current.children, nextChild],
        activeChildId: nextChild.id,
      };
    });
    setEditingChild(undefined);
    setView('planner');
  }

  function removeChild(child: ChildProfile) {
    if (!window.confirm(t('deleteConfirm'))) return;
    removePreviousChild(child.id);
    updateState((current) => {
      const children = current.children.filter((item) => item.id !== child.id);
      return { ...current, children, term1Children: current.term1Children.filter((item) => item.id !== child.id),
        activeChildId: current.activeChildId === child.id ? children[0]?.id ?? null : current.activeChildId };
    });
  }

  function openPlanner(childId: string) {
    updateState((current) => ({ ...current, activeChildId: childId }));
    setDay('all');
    setView('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSchoolAssignments() {
    setDay('all');
    setTime('all');
    setSearch('');
    setCategory('schoolAssignments');
    setFiltersOpen(false);
  }

  function toggleActivity(activity: Activity) {
    if (!activeChild || !activity.selectable) return;
    if (activeChild.selectedActivityIds.includes(activity.key)) {
      removeSelection(activeChild.id, activity.key);
      return;
    }
    const conflicts = getConflicts(activity, selectedActivities);
    const school = Boolean(activity.schoolPlacement);
    if (school || conflicts.length) {
      setSelectionPrompt({ childId: activeChild.id, target: activity, conflicts, school });
      return;
    }
    applySelection(activeChild.id, activity, false);
  }

  function applySelection(childId: string, activity: Activity, school: boolean) {
    updateState((current) => ({
      ...current,
      children: current.children.map((child) => {
        if (child.id !== childId || child.selectedActivityIds.includes(activity.key)
          || !isEligibleForChild(activity, child, school)) return child;
        const conflicts = getConflicts(activity, getActiveSelections(child, activitiesById));
        if (!school && conflicts.some((item) => isSchoolConfirmed(child, item.key))) return child;
        const replaced = new Set(school ? [] : conflicts.map((item) => item.key));
        return {
          ...child, selectedActivityIds: [...child.selectedActivityIds.filter((key) => !replaced.has(key)), activity.key],
          schoolActivityIds: school ? [...(child.schoolActivityIds ?? []), activity.key] : child.schoolActivityIds,
        };
      }),
    }));
    showNotice(t('selectionSaved'));
  }

  function removeSelection(childId: string, activityId: string) {
    const child = state.children.find((item) => item.id === childId);
    if (!child) return;
    if (isSchoolConfirmed(child, activityId) && !window.confirm(t('schoolRemove'))) return;
    updateState((current) => ({ ...current, children: current.children.map((item) => item.id === childId ? {
      ...item, selectedActivityIds: item.selectedActivityIds.filter((id) => id !== activityId),
      schoolActivityIds: item.schoolActivityIds?.filter((id) => id !== activityId),
    } : item) }));
  }

  function findReplacement(childId: string, replacementDay: Weekday | null) {
    updateState((current) => ({ ...current, activeChildId: childId }));
    setDay(replacementDay ?? 'all');
    setSearch('');
    setCategory('all');
    setTime('all');
    setView('planner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function markChangesReviewed() {
    updateState((current) => ({ ...current, catalogRevision: catalog.revision }));
    showNotice(t('changesReviewed'));
  }

  function acknowledgeAnnouncement(openSummary: boolean) {
    updateState((current) => ({ ...current, announcementRevisionSeen: catalog.revision }));
    if (openSummary && state.children.length) {
      setView('summary');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function confirmSelection() {
    if (!selectionPrompt) return;
    applySelection(selectionPrompt.childId, selectionPrompt.target, selectionPrompt.school);
    setSelectionPrompt(null);
  }

  function acknowledgePeriod(openArchive: boolean) {
    updateState((current) => ({ ...current, newPeriodSeen: true }));
    if (openArchive) setView('archive');
  }

  function showNotice(message: string) {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 2600);
  }

  function resetAll() {
    if (!window.confirm(t('resetConfirm'))) return;
    setState(clearState(catalog.revision));
    setView('children');
  }

  async function downloadPng() {
    const summary = summaryRef.current;
    if (!summary?.querySelector('.summary-sheet')) return;
    const { toBlob } = await import('html-to-image');
    summary.classList.add('is-exporting-png');
    let blob: Blob | null;
    try {
      blob = await toBlob(summary, { backgroundColor: '#fbf8f1', pixelRatio: 2 });
    } finally {
      summary.classList.remove('is-exporting-png');
    }
    if (!blob) return;
    const link = document.createElement('a');
    link.download = view === 'archive' ? 'headstart-eca-term-1.png' : 'headstart-eca-term-2-3.png';
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function sharePlan() {
    if (navigator.share) {
      await navigator.share({ title: 'HeadStart ECA Picker', text: t('unofficial'), url: APP_URL }).catch(() => undefined);
    } else {
      await navigator.clipboard?.writeText(APP_URL);
      showNotice(APP_URL);
    }
  }

  const daysToRender = day === 'all' ? weekdays : [day];
  const unscheduledActivities = day === 'all' ? eligibleActivities.filter((activity) => activity.sessions.length === 0) : [];
  const hasListedActivities = eligibleActivities.some((activity) => activity.sessions.length > 0) || unscheduledActivities.length > 0;
  const showCatalogAnnouncement = state.children.length > 0 && state.announcementRevisionSeen !== catalog.revision;
  const periodLabel = formatTemplate(t('subtitle'), { year: period.academicYear });
  const quotaExplanation = formatTemplate(t('quotaExplanation'), { fee: formatThb(period.extraFeeThb, locale) });
  const reservationNote = formatTemplate(t('schoolReservationNote'), { date: formatSchoolDate(period.reservationDeclineDate, locale) });
  const protectedConflict = Boolean(selectionPrompt && !selectionPrompt.school
    && state.children.some((child) => child.id === selectionPrompt.childId && selectionPrompt.conflicts.some((item) => isSchoolConfirmed(child, item.key))));
  const updateDate = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: 'medium' }).format(new Date(catalog.meta.generatedAt));
  const updateMessage = formatTemplate(t('catalogUpdateBody'), {
    date: updateDate,
    added: catalog.changeSummary.added,
    restored: catalog.changeSummary.restored ?? 0,
    retired: catalog.changeSummary.retired,
    changed: catalog.changeSummary.changed,
    schedules: catalog.changeSummary.scheduleChanges,
    fees: catalog.changeSummary.feeChanges,
  });

  function renderCard(activity: Activity) {
    if (!activeChild || !activePricing) return null;
    const selected = activeChild.selectedActivityIds.includes(activity.key);
    const confirmed = isSchoolConfirmed(activeChild, activity.key);
    const conflicts = selected ? [] : getConflicts(activity, selectedActivities);
    const canReplace = !activity.schoolPlacement && !conflicts.some((item) => isSchoolConfirmed(activeChild, item.key));
    const price = selected ? activePricing.prices.get(activity.key) ?? activity.feeThb
      : getEffectivePrice(activity, selectedActivities, activeChild.grade, canReplace ? conflicts : []);
    const action = confirmed ? t('schoolConfirmed') : !selected && activity.schoolPlacement ? t('schoolConfirm') : undefined;

    return <ActivityCard key={activity.key} activity={activity} locale={locale} selected={selected}
      conflicted={conflicts.length > 0} price={price} action={action} schoolConfirmed={confirmed} onToggle={() => toggleActivity(activity)} />;
  }

  return (
    <div className="app-shell">
      <header className="site-header no-print">
        <button className="brand" type="button" onClick={() => setView('children')} aria-label={t('children')}>
          <span className="brand-mark">H</span>
          <span><strong>{t('appTitle')}</strong><small>{periodLabel}</small></span>
        </button>
        <nav className="desktop-nav" aria-label="Primary">
          <button className={view === 'children' ? 'active' : ''} onClick={() => setView('children')}>{t('children')}</button>
          <button className={view === 'planner' ? 'active' : ''} disabled={!activeChild} onClick={() => activeChild && setView('planner')}>{t('planner')}</button>
          <button className={view === 'summary' ? 'active' : ''} disabled={!state.children.length} onClick={() => setView('summary')}>{t('summary')}</button>
        </nav>
        <a className="header-thanks" href="https://www.buymeacoffee.com/damuraiz" target="_blank" rel="noreferrer">
          <Heart size={16} />
          <span>{t('support')}</span>
        </a>
        <label className="language-select">
          <span className="language-flag" aria-hidden="true">{languageFlags[locale]}</span>
          <span className="sr-only">{t('language')}</span>
          <select value={locale} onChange={(event) => setState({ ...state, locale: event.target.value as Locale })}>
            {primaryLocales.map((item) => <option key={item} value={item}>{languageNames[item]}</option>)}
            <optgroup label={t('otherWorlds')}>
              {otherWorldLocales.map((item) => <option key={item} value={item}>{languageNames[item]}</option>)}
            </optgroup>
          </select>
        </label>
      </header>

      {view === 'children' && (
        <main>
          <section className="hero">
            <div className="hero-copy">
              <p className="eyebrow">{periodLabel}</p>
              <h1>{t('appTitle')}</h1>
              <p className="hero-lead">{formatTemplate(t('cycleWeeks'), { weeks: period.approximateWeeks })} {quotaExplanation}</p>
              <div className="hero-actions">
                <button className="button button-primary" onClick={() => setEditingChild(null)}><Plus size={19} />{t('addChild')}</button>
                <a className="button button-outline" href={PARENT_PORTAL} target="_blank" rel="noreferrer">{t('parentPortal')}<ExternalLink size={17} /></a>
              </div>
            </div>
            <BookingDates locale={locale} children={state.children} />
          </section>

          <section className="disclaimer-strip"><LockKeyhole size={22} /><div><strong>{t('unofficial')}</strong><p>{t('bookingOnly')}</p></div></section>

          {!state.newPeriodSeen && state.term1Children.length > 0 ? (
            <section className="catalog-update-banner content-width" aria-labelledby="new-period-title">
              <div className="catalog-update-icon"><RefreshCw size={22} /></div>
              <div className="catalog-update-copy"><h2 id="new-period-title">{t('newPeriodTitle')}</h2><p>{t('newPeriodBody')}</p></div>
              <div className="catalog-update-actions">
                <button className="button button-primary" type="button" onClick={() => acknowledgePeriod(true)}>{t('term1Archive')}</button>
                <button className="text-button" type="button" onClick={() => acknowledgePeriod(false)}>{t('understood')}</button>
              </div>
            </section>
          ) : showCatalogAnnouncement && (
            <section className="catalog-update-banner content-width" role="status">
              <div className="catalog-update-icon"><RefreshCw size={22} /></div>
              <div className="catalog-update-copy"><h2>{t('catalogUpdateTitle')}</h2><p>{updateMessage}</p></div>
              <div className="catalog-update-actions no-print">
                <button className="button button-primary" type="button" onClick={() => acknowledgeAnnouncement(true)}>{t('reviewSummary')}</button>
                <button className="text-button" type="button" onClick={() => acknowledgeAnnouncement(false)}>{t('understood')}</button>
              </div>
            </section>
          )}

          <section className="children-section content-width">
            <div className="section-heading">
              <div><p className="eyebrow">{t('totalChildren')}: {state.children.length}</p><h2>{t('children')}</h2></div>
              <div className="children-actions">
                {state.term1Children.length > 0 && state.newPeriodSeen && <button className="text-button" type="button" onClick={() => setView('archive')}>{t('term1Archive')}</button>}
                <button className="button button-outline" onClick={() => setEditingChild(null)}><Plus size={18} />{t('addChild')}</button>
              </div>
            </div>
            {state.children.length ? (
              <div className="children-grid">
                {state.children.map((child, index) => {
                  const activities = getActiveSelections(child, activitiesById);
                  const pricing = calculateChildPricing(activities, child.grade);
                  return (
                    <article className="child-card" key={child.id}>
                      <div className="child-card-top"><span className="child-number">{String(index + 1).padStart(2, '0')}</span><div className="child-menu"><button onClick={() => setEditingChild(child)} aria-label={t('edit')}><Pencil size={17} /></button><button onClick={() => removeChild(child)} aria-label={t('remove')}><Trash2 size={17} /></button></div></div>
                      <h3>{child.nickname || t('unnamedChild')}</h3>
                      <p>{child.campus === 'chaofah' ? 'Chaofah City' : 'Cherngtalay'} · {formatGrade(child.grade)}</p>
                      <div className="child-stats"><span><strong>{activities.length}</strong>{t('activities')}</span><span><strong>{formatThb(pricing.total, locale)}</strong>{t(pricing.unknownFeeCount ? 'knownTotal' : 'perTerm')}</span></div>
                      <button className="card-link" onClick={() => openPlanner(child.id)}>{t('openPlanner')}<ChevronRight size={18} /></button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state"><UsersRound size={36} /><h3>{t('addChild')}</h3><p>{t('privacyBody')}</p><button className="button button-primary" onClick={() => setEditingChild(null)}><Plus size={18} />{t('addChild')}</button></div>
            )}
          </section>

          <details className="school-info content-width">
            <summary>{t('schoolAssignments')}</summary>
            <p>{t('schoolConfirmBody')}</p>
            <p>{t('schoolVappNote')}</p>
            <p>{reservationNote}</p>
          </details>

          <section className="privacy-section content-width">
            <div><LockKeyhole size={25} /><h3>{t('privacyTitle')}</h3><p>{t('privacyBody')}</p></div>
            <div><CircleDollarSign size={25} /><h3>{t('perTerm')}</h3><p>{t('invoiceNote')}</p></div>
            <div><CheckCircle2 size={25} /><h3>{t('selectionSaved')}</h3><p>{t('bookingOnly')}</p></div>
          </section>
        </main>
      )}

      {view === 'planner' && activeChild && activePricing && (
        <main className="planner-page">
          <div className="planner-toolbar content-width no-print">
            <button className="back-button" onClick={() => setView('children')}><ArrowLeft size={18} />{t('back')}</button>
            <div className="child-switcher">
              {state.children.map((child) => <button key={child.id} className={child.id === activeChild.id ? 'active' : ''} onClick={() => openPlanner(child.id)}>{child.nickname || t('unnamedChild')}</button>)}
            </div>
            <button className="mobile-filter-button" onClick={() => setFiltersOpen(!filtersOpen)}><Filter size={18} />{t('filters')}</button>
          </div>

          <div className="planner-layout content-width">
            <aside className={`filter-panel no-print ${filtersOpen ? 'is-open' : ''}`}>
              <div className="filter-heading"><h2>{t('filters')}</h2><button onClick={() => { setSearch(''); setCategory('all'); setTime('all'); setDay('all'); }}>{t('clearFilters')}</button></div>
              <label className="search-field"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('searchPlaceholder')} /></label>
              <FilterGroup title={t('categories')} value={category} options={['all', 'headstart', 'paid', 'external', 'academy', 'schoolAssignments']} label={t} onChange={(value) => setCategory(value as CategoryFilter)} />
              <FilterGroup title={t('time')} value={time} options={['all', 'early', 'standard', 'extended', 'weekend']} label={t} onChange={(value) => setTime(value as TimeFilter)} />
              <div className="allowance-note"><p>{schoolSection(activeChild.grade) === 'foundation' ? t('foundationFees') : quotaExplanation}</p></div>
            </aside>

            <section className="catalog-panel">
              <div className="catalog-heading">
                <div><p className="eyebrow">{activeChild.campus === 'chaofah' ? 'Chaofah City' : 'Cherngtalay'} · {formatGrade(activeChild.grade)}</p><h1>{activeChild.nickname || t('unnamedChild')}</h1></div>
                <div className="catalog-heading-actions">
                  <button className="button button-outline" type="button" aria-pressed={category === 'schoolAssignments'} onClick={openSchoolAssignments}>{t('schoolAssignments')}</button>
                  <div className="selected-count"><strong>{selectedActivities.length}</strong><span>{t('selected')}</span></div>
                </div>
              </div>
              <SelectionReview
                locale={locale}
                issues={activeReviewIssues}
                onRemove={(activityId) => removeSelection(activeChild.id, activityId)}
                onFindReplacement={(replacementDay) => findReplacement(activeChild.id, replacementDay)}
                onMarkReviewed={markChangesReviewed}
              />
              {category === 'schoolAssignments' && <div className="school-info"><p>{t('schoolConfirmBody')}</p><p>{t('schoolVappNote')}</p><p>{reservationNote}</p></div>}
              <div className="day-tabs no-print" role="tablist" aria-label={t('time')}>
                {(['all', ...weekdays] as const).map((item) => <button role="tab" aria-selected={day === item} className={day === item ? 'active' : ''} key={item} onClick={() => setDay(item)}>{t(item)}</button>)}
              </div>
              {hasListedActivities ? daysToRender.map((renderDay) => {
                const activities = sortActivitiesForDay(eligibleActivities.filter((activity) => activityOccursOn(activity, renderDay)), renderDay);
                if (!activities.length) return null;
                return (
                  <section className="day-section" key={renderDay}>
                    <div className="day-heading"><h2>{t(renderDay)}</h2><span>{activities.length} {t('activities')}</span></div>
                    <div className="activity-grid">{activities.map(renderCard)}</div>
                  </section>
                );
              }) : <div className="empty-state compact"><Menu size={30} /><h3>{t('noActivities')}</h3><button className="text-button" onClick={() => { setSearch(''); setCategory('all'); setTime('all'); setDay('all'); }}>{t('clearFilters')}</button></div>}
              {unscheduledActivities.length > 0 && <section className="day-section">
                <div className="day-heading"><h2>{t('unscheduled')}</h2></div>
                <div className="activity-grid">{unscheduledActivities.map(renderCard)}</div>
              </section>}
            </section>
          </div>

          <div className="mobile-total no-print">
            <div><span>{selectedActivities.length} {t('selected')}{activePricing.unknownFeeCount > 0 && ` · ${t('knownTotal')}`}</span><strong>{formatThb(activePricing.total, locale)}</strong></div>
            <button onClick={() => setView('summary')}>{t('summary')}<ChevronRight size={18} /></button>
          </div>
        </main>
      )}

      {(view === 'summary' || view === 'archive') && (
        <main className="summary-page content-width">
          <div className="summary-actions no-print">
            <button className="back-button" onClick={() => setView('children')}><ArrowLeft size={18} />{t('back')}</button>
            <div>
              <button className="button button-outline" onClick={() => { if (summaryRef.current?.querySelector('.summary-sheet')) window.print(); }}><Printer size={17} />{t('print')}</button>
              <button className="button button-outline" onClick={downloadPng}><Download size={17} />{t('download')}</button>
              <button className="button button-primary" onClick={sharePlan}><Share2 size={17} />{t('share')}</button>
            </div>
          </div>
          <div className="summary-export" ref={summaryRef}>
            {view === 'archive' ? <Suspense fallback={<p role="status">{t('term1Archive')}…</p>}>
              <ArchiveSummary locale={locale} children={state.term1Children} />
            </Suspense> : <Summary
              locale={locale}
              periodLabel={periodLabel}
              children={state.children}
              activitiesById={activitiesById}
              onPlan={openPlanner}
              reviewIssuesByChild={reviewIssuesByChild}
              onRemoveSelection={removeSelection}
              onFindReplacement={findReplacement}
              onMarkReviewed={markChangesReviewed}
            />}
            <div className="png-export-credit" aria-hidden="true">
              <span>ECA Picker</span>
              <strong>https://headstart.dnx.team/</strong>
            </div>
          </div>
          <div className="share-links no-print">
            <span>{t('share')}:</span>
            <a href={`https://t.me/share/url?url=${encodeURIComponent(APP_URL)}`} target="_blank" rel="noreferrer">Telegram</a>
            <a href={`https://wa.me/?text=${encodeURIComponent(APP_URL)}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(APP_URL)}`} target="_blank" rel="noreferrer">LINE</a>
          </div>
        </main>
      )}

      <footer className="site-footer no-print">
        <div><strong>{t('unofficial')}</strong><span>{t('dataUpdated')}: {new Date(catalog.meta.generatedAt).toLocaleDateString()}</span></div>
        <div className="footer-links">
          {catalog.meta.sources.map((source) => <a key={source.campus} href={source.url} target="_blank" rel="noreferrer">{source.campus === 'chaofah' ? 'Chaofah' : 'Cherngtalay'} data</a>)}
          <a href="https://headstartphuket.com/downloads/2929" target="_blank" rel="noreferrer">ECA rules</a>
          <a href="https://www.buymeacoffee.com/damuraiz" target="_blank" rel="noreferrer"><Heart size={15} />{t('support')}</a>
          <button onClick={resetAll}>{t('reset')}</button>
          <AnalyticsControls locale={locale} />
        </div>
      </footer>

      {editingChild !== undefined && <ChildEditor locale={locale} child={editingChild} onSave={saveChild} onClose={() => setEditingChild(undefined)} />}
      {selectionPrompt && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal conflict-modal" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
            <h2 id="conflict-title">{t(selectionPrompt.school ? 'schoolConfirm' : 'conflictTitle')}</h2>
            <p>{t(selectionPrompt.school ? 'schoolConfirmBody' : protectedConflict ? 'schoolConflict' : 'conflictBody')}</p>
            {selectionPrompt.target.schoolPlacement === 'vapp' && <p>{t('schoolVappNote')}</p>}
            {selectionPrompt.target.schoolPlacement === 'reserved' && <p>{reservationNote}</p>}
            {selectionPrompt.school && selectionPrompt.conflicts.length > 0 && <p>{t('schoolBothConflict')}</p>}
            <div className="conflict-pair">
              <strong>{selectionPrompt.target.title}</strong>
              {selectionPrompt.conflicts.length > 0 && <span aria-hidden="true">↕</span>}
              {selectionPrompt.conflicts.map((item) => <strong key={item.key}>{item.title}</strong>)}
            </div>
            <div className="modal-actions">
              <button autoFocus className="button button-quiet" onClick={() => setSelectionPrompt(null)}>{t(selectionPrompt.school ? 'cancel' : 'keepCurrent')}</button>
              {!protectedConflict && <button className="button button-primary" onClick={confirmSelection}>{t(selectionPrompt.school ? 'schoolConfirm' : 'replace')}</button>}
            </div>
          </section>
        </div>
      )}
      {notice && <div className="toast" role="status"><CheckCircle2 size={18} />{notice}</div>}
    </div>
  );
}

interface FilterGroupProps {
  title: string;
  value: string;
  options: readonly string[];
  label: (key: TranslationKey) => string;
  onChange: (value: string) => void;
}

function FilterGroup({ title, value, options, label, onChange }: FilterGroupProps) {
  return (
    <fieldset className="filter-group"><legend>{title}</legend>{options.map((option) => (
      <label key={option}><input type="radio" name={title} value={option} checked={value === option} onChange={() => onChange(option)} /><span>{label(option as TranslationKey)}</span></label>
    ))}</fieldset>
  );
}

function formatTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key) => key in values ? String(values[key]) : placeholder);
}
