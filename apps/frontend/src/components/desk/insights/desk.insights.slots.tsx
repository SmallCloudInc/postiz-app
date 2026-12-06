'use client';

import { FC, useMemo } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  formatCount,
  formatExact,
  formatHour,
  InsightsSlot,
} from '@gitroom/frontend/components/desk/insights/desk.insights.data';

// a 2026 Sunday, to name the weekdays
const weekdayName = (weekday: number) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(
    new Date(Date.UTC(2026, 10, 1 + weekday))
  );

// Average impressions of original posts by posting slot and weekday, darker
// for more. Weekdays and weekends have different slots, so a cell can be no
// slot at all (blank).
export const DeskInsightsSlots: FC<{ slots: InsightsSlot[] }> = ({ slots }) => {
  const t = useT();
  const weekdays = useMemo(() => [...new Set(slots.map((s) => s.weekday))], [slots]);
  const times = useMemo(() => [...new Set(slots.map((s) => s.time))].sort(), [slots]);
  const max = Math.max(...slots.map((s) => s.impressions ?? 0), 1);
  return (
    <section aria-labelledby="desk-insights-slots" className="flex flex-col gap-[8px]">
      <h2 id="desk-insights-slots" className="text-[18px] font-[700] text-desk-text">
        {t('desk_insights_slots', 'Slots by weekday')}
      </h2>
      <p className="text-[13px] font-[500] text-desk-muted">
        {t(
          'desk_insights_slots_hint',
          'Average impressions per original post, in ET. A post at another time counts for its nearest slot.'
        )}
      </p>
      {/* relative: holds the table's sr-only labels, which would stretch the shell */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[620px] table-fixed border-separate border-spacing-[2px] text-[13px]">
          <thead>
            <tr>
              <th scope="col" className="w-[76px]">
                <span className="sr-only">{t('desk_insights_slot', 'Slot')}</span>
              </th>
              {weekdays.map((weekday) => (
                <th key={weekday} scope="col" className="pb-[4px] text-[12px] font-[600] text-desk-muted">
                  {weekdayName(weekday)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {times.map((time) => (
              <tr key={time}>
                <th scope="row" className="text-[12px] font-[600] text-desk-muted text-start whitespace-nowrap">
                  {formatHour(+time.slice(0, 2), +time.slice(3))}
                </th>
                {weekdays.map((weekday) => {
                  const slot = slots.find((s) => s.weekday === weekday && s.time === time);
                  if (!slot) {
                    return <td key={weekday} />;
                  }
                  const share =
                    slot.impressions === null ? 0 : 6 + (slot.impressions / max) * 32;
                  return (
                    <td
                      key={weekday}
                      title={formatExact(slot.impressions)}
                      className="h-[44px] rounded-[6px] text-center text-desk-text"
                      style={{
                        background: share
                          ? `color-mix(in srgb, var(--desk-accent) ${share}%, var(--desk-bg))`
                          : 'var(--desk-surface)',
                      }}
                    >
                      {!!slot.posts && (
                        <>
                          <div className="leading-[18px] font-[700]">{formatCount(slot.impressions)}</div>
                          <div className="text-[11px] leading-[14px] font-[500]">
                            {slot.posts === 1
                              ? t('desk_insights_one_post', '1 post')
                              : t('desk_insights_posts_count', '{{posts}} posts', { posts: slot.posts })}
                          </div>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
