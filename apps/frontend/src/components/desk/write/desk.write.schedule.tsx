'use client';

import { FC, ReactNode, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskSkeleton } from '@gitroom/frontend/components/desk/ui/feedback';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { REVIEW_TIMEZONE } from '@gitroom/frontend/components/review/review.card';
import {
  ComposeSlot,
  ComposeView,
} from '@gitroom/frontend/components/desk/write/desk.write.data';

// The desk posts in Eastern time, whatever the browser's timezone: the
// review board's ET.
export const DESK_TIMEZONE = REVIEW_TIMEZONE;

const etFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: DESK_TIMEZONE, ...options });
const etParts = (date: Date) =>
  Object.fromEntries(
    etFormat({
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  ) as Record<string, string>;

// An ET wall clock (month 1-12) as the instant it is.
export const fromET = (y: number, m: number, d: number, h: number, min: number) => {
  const wall = Date.UTC(y, m - 1, d, h, min);
  let at = wall;
  // twice, so a guess on the other side of a DST switch settles
  for (let i = 0; i < 2; i++) {
    const p = etParts(new Date(at));
    const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    at += wall - seen;
  }
  return new Date(at);
};

// "1 PM", "10:30 AM"
export const formatSlotTime = (date: Date) => {
  const p = etParts(date);
  const hour = +p.hour % 12 || 12;
  const suffix = +p.hour < 12 ? 'AM' : 'PM';
  return +p.minute ? `${hour}:${p.minute.padStart(2, '0')} ${suffix}` : `${hour} ${suffix}`;
};
// "1:07"
export const formatClock = (date: Date) => {
  const p = etParts(date);
  return `${+p.hour % 12 || 12}:${p.minute.padStart(2, '0')}`;
};
// "Tue, Dec 8, 10:30 AM"
export const formatDayTime = (date: Date) =>
  `${etFormat({ weekday: 'short', month: 'short', day: 'numeric' }).format(date)}, ${formatSlotTime(date)}`;
// the ET day of an instant, "2026-12-08", as /compose/slots gives `date`
export const etDateOf = (date: Date) => {
  const p = etParts(date);
  return `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}`;
};
// "Tuesday Dec 8"
const formatDay = (date: Date) =>
  `${etFormat({ weekday: 'long' }).format(date)} ${etFormat({ month: 'short', day: 'numeric' }).format(date)}`;

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// A time he types, read in ET: "tomorrow at 9am", "in 3 hours", "fri 5pm",
// "dec 8 10:30am", "2026-12-08 14:30", "noon". A time without a day is the
// next time it comes round. Null when it can't be read or has passed.
export const parseTypedTime = (input: string, now = new Date()): Date | null => {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,]/g, '');
  if (!text) {
    return null;
  }
  const relative = /^in (\d+|an?|one) ?(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)$/.exec(text);
  if (relative) {
    const n = /^\d+$/.test(relative[1]) ? +relative[1] : 1;
    const unit = relative[2][0] === 'm' ? 60000 : relative[2][0] === 'h' ? 3600000 : 86400000;
    return new Date(now.getTime() + n * unit);
  }

  const today = etParts(now);
  let y = +today.year;
  let m = +today.month;
  let d = +today.day;
  let dayGiven = false;
  let rest = text;
  const take = (re: RegExp) => {
    const hit = re.exec(rest);
    if (hit) {
      rest = (rest.slice(0, hit.index) + rest.slice(hit.index + hit[0].length)).trim();
    }
    return hit;
  };
  const shift = (days: number) => {
    const date = new Date(Date.UTC(y, m - 1, d + days));
    y = date.getUTCFullYear();
    m = date.getUTCMonth() + 1;
    d = date.getUTCDate();
  };

  if (take(/\btoday\b/)) {
    dayGiven = true;
  } else if (take(/\btomorrow\b|\btmrw?\b/)) {
    shift(1);
    dayGiven = true;
  }
  const iso = take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    [y, m, d] = [+iso[1], +iso[2], +iso[3]];
    dayGiven = true;
  }
  const monthDay = take(new RegExp(`\\b(${MONTHS.join('|')})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`));
  if (monthDay) {
    const month = MONTHS.indexOf(monthDay[1]) + 1;
    const day = +monthDay[2];
    // a date that has passed this year is next year's
    y = month < m || (month === m && day < d) ? y + 1 : y;
    [m, d] = [month, day];
    dayGiven = true;
  }
  const weekday = take(new RegExp(`\\b(?:next )?(${WEEKDAYS.join('|')})[a-z]*\\b`));
  if (weekday) {
    const current = WEEKDAYS.indexOf(today.weekday.toLowerCase().slice(0, 3));
    const wanted = WEEKDAYS.indexOf(weekday[1]);
    shift(((wanted - current + 7) % 7) || 7);
    dayGiven = true;
  }
  take(/\bat\b/);

  let h: number | undefined;
  let min = 0;
  if (take(/\bnoon\b/)) {
    h = 12;
  } else if (take(/\bmidnight\b/)) {
    h = 0;
  } else {
    const time = take(/\b(\d{1,2})(?::(\d{2}))? ?(am|pm|a|p)?\b/);
    if (time) {
      h = +time[1];
      min = +(time[2] || 0);
      const suffix = time[3]?.[0];
      if (h > 23 || min > 59 || (suffix && (h < 1 || h > 12))) {
        return null;
      }
      if (suffix === 'p' && h < 12) {
        h += 12;
      } else if (suffix === 'a' && h === 12) {
        h = 0;
      } else if (!suffix && !time[2] && h < 7) {
        // "at 3" means the afternoon
        h += 12;
      }
    }
  }
  // anything left over is a word it doesn't know
  if (rest || h === undefined || m < 1 || m > 12 || d < 1 || d > 31) {
    return null;
  }
  let at = fromET(y, m, d, h, min);
  if (!dayGiven && at.getTime() <= now.getTime()) {
    shift(1);
    at = fromET(y, m, d, h, min);
  }
  return at.getTime() > now.getTime() ? at : null;
};

export type ReplySetting = 'everyone' | 'following' | 'mentionedUsers';

export const useReplyOptions = (): { value: ReplySetting; label: string }[] => {
  const t = useT();
  return useMemo(
    () => [
      { value: 'everyone', label: t('desk_write_reply_everyone', 'Everyone can reply') },
      { value: 'following', label: t('desk_write_reply_following', 'Accounts you follow') },
      { value: 'mentionedUsers', label: t('desk_write_reply_mentioned', 'Only accounts you mention') },
    ],
    [t]
  );
};

type ScheduleView = 'browse' | 'next';

// The Schedule dialog (Paper "Write — schedule dialog, browse queue"): a
// typed time, the next free slot, the slots of the week, the reply setting.
export const DeskWriteSchedule: FC<{
  open: boolean;
  onClose: () => void;
  slots?: ComposeSlot[];
  slotsLoading: boolean;
  queue: ComposeView[];
  // the post being edited, so its own slot reads as "This post"
  postId: string | null;
  busy: boolean;
  onNext: () => void;
  onSlot: (slot: string) => void;
  onAt: (at: Date) => void;
  reply: ReplySetting;
  onReply: (reply: ReplySetting) => void;
  onPreview: () => void;
  channel: { name: string; handle: string; picture?: string | null };
  // Best time comes from Insights' best hour (SMA-89); until then it is
  // shown disabled
  bestTime?: Date | null;
}> = ({
  open,
  onClose,
  slots,
  slotsLoading,
  queue,
  postId,
  busy,
  onNext,
  onSlot,
  onAt,
  reply,
  onReply,
  onPreview,
  channel,
  bestTime,
}) => {
  const t = useT();
  const replyOptions = useReplyOptions();
  const [typed, setTyped] = useState('');
  const [view, setView] = useState<ScheduleView>('browse');
  useEffect(() => {
    if (open) {
      setTyped('');
      setView('browse');
    }
  }, [open]);
  const parsed = useMemo(() => parseTypedTime(typed), [typed]);
  const nextFree = slots?.find((s) => s.free || s.postId === postId);

  // the first line of each desk post, for the slots they take
  const textOf = useMemo(
    () =>
      Object.fromEntries(
        queue.map((p) => [p.postId, p.parts[0]?.text.split('\n')[0] || ''])
      ),
    [queue]
  );
  const days = useMemo(() => {
    const byDay: { date: string; label: string; slots: ComposeSlot[] }[] = [];
    for (const slot of slots || []) {
      const last = byDay[byDay.length - 1];
      if (last?.date === slot.date) {
        last.slots.push(slot);
      } else {
        byDay.push({ date: slot.date, label: formatDay(new Date(slot.slot)), slots: [slot] });
      }
    }
    return byDay;
  }, [slots]);

  return (
    <DeskDialog
      open={open}
      onClose={onClose}
      width={732}
      title={t('desk_write_schedule', 'Schedule')}
      description={
        <span className="inline-flex flex-wrap items-center gap-[6px]">
          {t('desk_write_times_in', 'All times in')}
          <span className="px-[8px] py-[1px] rounded-full bg-desk-subtle text-desk-text font-[700] text-[13px]">
            America › Toronto
          </span>
          {t('desk_write_timezone', 'timezone.')}
        </span>
      }
    >
      <div className="flex flex-col gap-[14px]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (parsed && !busy) {
              onAt(parsed);
            }
          }}
          className="flex flex-col gap-[6px]"
        >
          <label className="flex items-center gap-[10px] h-[46px] px-[14px] rounded-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)] focus-within:shadow-[inset_0_0_0_1px_var(--desk-accent),0_0_0_3px_var(--desk-accent-soft)]">
            <DeskIcon name="clock" className="text-desk-muted" />
            <span className="sr-only">{t('desk_write_type_time', 'Type a time')}</span>
            <input
              data-desk-autofocus
              data-desk-ring="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={t('desk_write_type_time_placeholder', 'Type any time, eg: “tomorrow at 9am” or “in 3 hours”')}
              className="flex-1 min-w-0 bg-transparent text-[15px] font-[500] text-desk-text placeholder:text-desk-muted outline-none"
            />
          </label>
          {!!typed.trim() && (
            <div className="flex items-center gap-[8px] min-h-[34px]" aria-live="polite">
              {parsed ? (
                <>
                  <span className="text-[13px] font-[600] text-desk-text">
                    {formatDayTime(parsed)} ET
                  </span>
                  <span className="text-[12px] font-[500] text-desk-muted">
                    {t('desk_write_exact', 'exactly, no jitter')}
                  </span>
                  <DeskButton type="submit" variant="primary" size="sm" loading={busy} className="ms-auto">
                    {t('desk_write_schedule_at', 'Schedule at this time')} ↵
                  </DeskButton>
                </>
              ) : (
                <span className="text-[13px] font-[600] text-desk-warning">
                  {t('desk_write_cant_read_time', 'Can’t read that as a time to come. Try “fri 5pm” or “in 2 hours”.')}
                </span>
              )}
            </div>
          )}
        </form>

        <div className="grid grid-cols-3 gap-[10px]">
          <ModeButton
            active={view === 'next'}
            icon="arrow"
            disabled={!nextFree || busy}
            onClick={() => {
              setView('next');
              onNext();
            }}
          >
            {t('desk_write_next_slot', 'Next slot')}
          </ModeButton>
          <ModeButton active={view === 'browse'} icon="weekly" onClick={() => setView('browse')}>
            {t('desk_write_browse_queue', 'Browse queue')}
          </ModeButton>
          <DeskTooltip
            content={
              bestTime
                ? formatDayTime(bestTime)
                : t('desk_write_best_time_pending', 'Needs Insights (best hour not computed yet)')
            }
          >
            {/* aria-disabled, not disabled: the tooltip still shows on
                hover and focus */}
            <ModeButton
              icon="clock"
              unavailable={!bestTime}
              disabled={busy}
              onClick={() => bestTime && onAt(bestTime)}
            >
              {t('desk_write_best_time', 'Best time')}
            </ModeButton>
          </DeskTooltip>
        </div>

        <div className="h-[250px] overflow-y-auto rounded-[12px] shadow-[inset_0_0_0_1px_var(--desk-border)] p-[10px]">
          {slotsLoading && !slots ? (
            <DeskSkeleton lines={6} className="p-[8px]" />
          ) : !days.length ? (
            <div className="p-[12px] text-[13px] font-[500] text-desk-muted">
              {t('desk_write_no_slots', 'No slots in the next 7 days.')}
            </div>
          ) : (
            days.map((day) => (
              <section key={day.date} aria-label={day.label} className="flex flex-col gap-[4px] pb-[8px]">
                <h3 className="px-[4px] pt-[4px] pb-[4px] text-[13px] font-[700] text-desk-text">{day.label}</h3>
                {day.slots.map((slot) => {
                  const mine = !!postId && slot.postId === postId;
                  const time = formatSlotTime(new Date(slot.slot));
                  return slot.free ? (
                    <button
                      key={slot.slot}
                      type="button"
                      disabled={busy}
                      onClick={() => onSlot(slot.slot)}
                      aria-label={t('desk_write_schedule_here_at', 'Schedule here, {{day}} {{time}}', { day: day.label, time })}
                      className="group h-[40px] px-[14px] flex items-center gap-[12px] rounded-[8px] bg-desk-surface hover:bg-desk-subtle text-start disabled:opacity-45"
                    >
                      <span className="w-[72px] text-[13px] font-[600] text-desk-text">{time}</span>
                      <span className="ms-auto inline-flex items-center gap-[6px] text-[13px] font-[500] text-desk-muted group-hover:text-desk-text">
                        <DeskIcon name="weekly" size={14} />
                        {t('desk_write_schedule_here', 'Schedule here')}
                      </span>
                    </button>
                  ) : (
                    <div key={slot.slot} className="h-[40px] px-[14px] flex items-center gap-[12px]">
                      <span className="w-[72px] text-[13px] font-[600] text-desk-text">{time}</span>
                      <span className="flex-1 min-w-0 truncate text-[13px] font-[500] text-desk-muted">
                        {(slot.postId && textOf[slot.postId]) || ''}
                      </span>
                      <span className="text-[13px] font-[500] text-desk-muted">
                        {mine ? t('desk_write_this_post', 'This post') : t('desk_write_taken', 'Taken')}
                      </span>
                    </div>
                  );
                })}
              </section>
            ))
          )}
        </div>
        <p className="text-[13px] font-[500] text-desk-muted">
          {t('desk_write_jitter_note', 'Picking a slot adds a few minutes of jitter. A typed time is used exactly.')}
        </p>
      </div>
      <div className="mt-[20px] -mx-[24px] -mb-[24px] px-[24px] py-[16px] border-t border-desk-border flex flex-wrap items-center gap-[12px]">
        <span
          role="switch"
          aria-checked="true"
          aria-disabled="true"
          aria-label={t('desk_write_post_to', 'Post to {{name}}', { name: channel.handle })}
          className="w-[34px] h-[20px] rounded-full bg-desk-accent inline-flex items-center justify-end px-[3px]"
        >
          <span className="w-[14px] h-[14px] rounded-full bg-desk-bg" />
        </span>
        <DeskAvatar name={channel.name} src={channel.picture} size={28} />
        <span className="flex flex-col min-w-0">
          <span className="text-[14px] font-[700] text-desk-text truncate">{channel.name}</span>
          <span className="text-[12px] font-[500] text-desk-muted">{channel.handle} · 𝕏</span>
        </span>
        <label className="ms-auto">
          <span className="sr-only">{t('desk_write_who_can_reply', 'Who can reply')}</span>
          <select
            value={reply}
            onChange={(e) => onReply(e.target.value as ReplySetting)}
            className="h-[34px] px-[10px] rounded-[8px] bg-desk-bg text-[13px] font-[600] text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)]"
          >
            {replyOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onPreview}
          className="text-[13px] font-[700] text-desk-accent hover:underline"
        >
          {t('desk_write_preview', 'Preview')}
        </button>
      </div>
    </DeskDialog>
  );
};

const ModeButton: FC<{
  children: ReactNode;
  icon: 'arrow' | 'weekly' | 'clock';
  active?: boolean;
  disabled?: boolean;
  unavailable?: boolean;
  onClick: () => void;
}> = ({ children, icon, active, disabled, unavailable, onClick }) => (
  <button
    type="button"
    aria-pressed={!!active}
    aria-disabled={unavailable || undefined}
    disabled={disabled}
    onClick={unavailable ? undefined : onClick}
    className={clsx(
      'w-full h-[38px] inline-flex items-center justify-center gap-[8px] rounded-[10px] text-[14px] font-[600] transition-colors disabled:opacity-45',
      unavailable && 'opacity-45 cursor-not-allowed',
      active
        ? 'bg-desk-accent-soft text-desk-accent shadow-[inset_0_0_0_1px_var(--desk-accent)]'
        : 'bg-desk-bg text-desk-text shadow-[inset_0_0_0_1px_var(--desk-border)] hover:bg-desk-surface'
    )}
  >
    <DeskIcon name={icon} size={15} />
    {children}
  </button>
);
