'use client';

import { FC, FormEvent, useMemo, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskCard } from '@gitroom/frontend/components/desk/ui/card';
import { DeskProgressBar } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { readError } from '@gitroom/frontend/components/desk/write/desk.write.data';
import { etDateOf } from '@gitroom/frontend/components/desk/write/desk.write.schedule';
import { DeskWeeklyTrend } from '@gitroom/frontend/components/desk/weekly/desk.weekly.charts';
import {
  formatDate,
  formatNumber,
  mondayOf,
  useWeeklyRefresh,
  VerifiedSnapshot,
} from '@gitroom/frontend/components/desk/weekly/desk.weekly.data';

const IMPRESSIONS_GOAL = 500000;
const FOLLOWERS_GOAL = 500;

// "201,345" as a count, null when empty, undefined when it isn't one
const readCount = (value: string) => {
  const digits = value.replace(/[,\s]/g, '');
  return !digits ? null : /^\d{1,9}$/.test(digits) ? Number(digits) : undefined;
};

// The verified box: X's figures from the creator dashboard, typed in by hand.
// X's figure is a rolling window, so the bars show the latest snapshot and
// weeks are never added up. An entry is saved on the week of its "as of" day,
// whichever week is open, and Social's review is never touched.
export const DeskWeeklyVerified: FC<{ snapshots: VerifiedSnapshot[] }> = ({ snapshots }) => {
  const t = useT();
  return (
    <DeskCard className="flex flex-col gap-[20px]">
      <div className="flex flex-col gap-[2px]">
        <h2 className="text-[15px] font-[700] text-desk-text">
          {t('desk_weekly_verified', 'Verified progress')}
        </h2>
        <p className="text-[13px] font-[500] text-desk-muted">
          {t('desk_weekly_verified_hint', 'From X’s creator dashboard. It counts a rolling window, so each entry stands on its own.')}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[24px]">
        <DeskWeeklyProgress
          label={t('desk_weekly_verified_impressions', 'Verified impressions')}
          goal={IMPRESSIONS_GOAL}
          field="verifiedImpressions"
          snapshots={snapshots}
        />
        <DeskWeeklyProgress
          label={t('desk_weekly_verified_followers', 'Verified followers')}
          goal={FOLLOWERS_GOAL}
          field="verifiedFollowers"
          snapshots={snapshots}
        />
      </div>
      <DeskWeeklyVerifiedForm snapshots={snapshots} />
    </DeskCard>
  );
};

const DeskWeeklyProgress: FC<{
  label: string;
  goal: number;
  field: 'verifiedImpressions' | 'verifiedFollowers';
  snapshots: VerifiedSnapshot[];
}> = ({ label, goal, field, snapshots }) => {
  const t = useT();
  // oldest first, the entries that have this figure
  const points = useMemo(
    () =>
      snapshots
        .filter((s) => s[field] !== null)
        .map((s) => ({ date: etDateOf(new Date(s.verifiedAsOf)), value: s[field]! })),
    [snapshots, field]
  );
  const latest = points[points.length - 1];
  return (
    <section aria-label={label} className="min-w-0 flex flex-col gap-[8px]">
      <div className="flex flex-wrap items-baseline gap-x-[6px]">
        <span className="text-[28px] leading-[34px] font-[700] tracking-[-0.02em] text-desk-text">
          {latest ? formatNumber(latest.value) : '–'}
        </span>
        <span className="text-[13px] font-[600] text-desk-muted">
          {t('desk_weekly_of_goal', 'of {{goal}}', { goal: formatNumber(goal) })}
        </span>
      </div>
      <DeskProgressBar label={label} value={Math.min(latest?.value || 0, goal)} max={goal} />
      <div className="flex flex-wrap justify-between gap-x-[8px] text-[13px] font-[500] text-desk-muted">
        <span>{label}</span>
        <span>
          {latest
            ? t('desk_weekly_as_of', '{{percent}}% as of {{date}}', {
                percent: formatNumber(Math.floor((latest.value / goal) * 1000) / 10),
                date: formatDate(latest.date),
              })
            : t('desk_weekly_no_entry', 'No entry yet')}
        </span>
      </div>
      {points.length > 1 && <DeskWeeklyTrend label={label} points={points} />}
    </section>
  );
};

const DeskWeeklyVerifiedForm: FC<{ snapshots: VerifiedSnapshot[] }> = ({ snapshots }) => {
  const t = useT();
  const fetch = useFetch();
  const toast = useDeskToast();
  const refresh = useWeeklyRefresh();
  const today = etDateOf(new Date());
  // what he typed; on the day of a saved entry, a field he hasn't touched
  // shows that entry. On another day both start empty, so a figure never gets
  // a date it wasn't read on.
  const [typed, setTyped] = useState<{ impressions?: string; followers?: string; asOf?: string }>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const asOf = typed.asOf ?? today;
  const week = mondayOf(asOf);
  const saved = snapshots.find((s) => s.weekStart === week);
  const savedDay = saved && etDateOf(new Date(saved.verifiedAsOf));
  const sameDay = savedDay === asOf ? saved : undefined;
  const impressions = typed.impressions ?? sameDay?.verifiedImpressions?.toLocaleString('en-US') ?? '';
  const followers = typed.followers ?? sameDay?.verifiedFollowers?.toLocaleString('en-US') ?? '';

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const verifiedImpressions = readCount(impressions);
    const verifiedFollowers = readCount(followers);
    if (verifiedImpressions === undefined || verifiedFollowers === undefined) {
      return setError(t('desk_weekly_not_a_number', 'Type whole numbers, such as 201,345.'));
    }
    // clearing both figures of a saved entry removes it
    const removing = verifiedImpressions === null && verifiedFollowers === null;
    if (removing && !sameDay) {
      return setError(t('desk_weekly_nothing_typed', 'Type at least one figure.'));
    }
    if (!week || asOf > today) {
      return setError(t('desk_weekly_bad_date', 'Pick a date up to today.'));
    }
    setError('');
    setSaving(true);
    try {
      const res = await fetch(`/weekly-reviews/${week}/verified`, {
        method: 'PUT',
        body: JSON.stringify({
          verifiedImpressions,
          verifiedFollowers,
          // today is the API's now; 05:00 UTC is on the same ET day all year
          ...(asOf === today ? {} : { verifiedAsOf: `${asOf}T05:00:00.000Z` }),
        }),
      });
      if (!res.ok) {
        return setError(await readError(res));
      }
      await refresh();
      setTyped({});
      toast.success(
        removing
          ? t('desk_weekly_removed', 'Removed the entry from {{date}}', { date: formatDate(asOf) })
          : t('desk_weekly_saved', 'Saved as of {{date}}', { date: formatDate(asOf) })
      );
    } catch {
      setError(t('desk_weekly_save_failed', 'Couldn’t save. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-[8px] pt-[16px] border-t border-desk-border">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_160px_auto] items-end gap-[12px]">
        <DeskInput
          label={t('desk_weekly_verified_impressions', 'Verified impressions')}
          inputMode="numeric"
          autoComplete="off"
          value={impressions}
          onChange={(e) => setTyped((v) => ({ ...v, impressions: e.target.value }))}
        />
        <DeskInput
          label={t('desk_weekly_verified_followers', 'Verified followers')}
          inputMode="numeric"
          autoComplete="off"
          value={followers}
          onChange={(e) => setTyped((v) => ({ ...v, followers: e.target.value }))}
        />
        <DeskInput
          label={t('desk_weekly_as_of_label', 'As of')}
          type="date"
          max={today}
          value={asOf}
          onChange={(e) => setTyped((v) => ({ ...v, asOf: e.target.value }))}
        />
        <DeskButton type="submit" variant="primary" loading={saving} className="!h-[36px]">
          {t('desk_weekly_save', 'Save')}
        </DeskButton>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] font-[600] text-desk-danger">
          {error}
        </p>
      ) : (
        savedDay && (
          <p className="text-[13px] font-[500] text-desk-muted">
            {sameDay
              ? t('desk_weekly_edits', 'Saving changes the entry from {{date}}. Clear both figures to remove it.', {
                  date: formatDate(savedDay),
                })
              : t('desk_weekly_replaces', 'One entry a week: saving replaces both figures from {{date}}.', {
                  date: formatDate(savedDay),
                })}
          </p>
        )
      )}
    </form>
  );
};
