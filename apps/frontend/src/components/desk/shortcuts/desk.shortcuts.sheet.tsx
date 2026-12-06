'use client';

import { FC, Fragment } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import {
  DeskShortcutGroup,
  useDeskShortcutRegistry,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';

// `?`: every shortcut that is registered right now, read from the registry,
// so a page's own shortcuts show up while that page is open.
export const DeskShortcutsSheet: FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const t = useT();
  const registry = useDeskShortcutRegistry();
  const columns: { id: string; label: string; groups: DeskShortcutGroup[] }[] = [
    { id: 'global', label: t('desk_shortcuts_global', 'Global'), groups: ['navigate', 'actions'] },
    { id: 'editor', label: t('desk_shortcuts_editor', 'Editor'), groups: ['editor'] },
    { id: 'list', label: t('desk_shortcuts_lists', 'Lists'), groups: ['list'] },
  ];

  return (
    <DeskDialog
      open={open}
      onClose={onClose}
      title={t('desk_shortcut_sheet', 'Keyboard shortcuts')}
      width={760}
      escClose
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-[32px] gap-y-[20px] pt-[4px]">
        {columns.map((group) => {
          const items = registry.filter((s) => group.groups.includes(s.group));
          if (!items.length) {
            return null;
          }
          return (
            <section key={group.id} aria-label={group.label} className="flex flex-col">
              <h3 className="pb-[6px] text-[12px] font-[700] tracking-[0.04em] uppercase text-desk-muted">
                {group.label}
              </h3>
              <dl className="flex flex-col">
                {items.map((s) => (
                  <div key={s.description} className="flex items-center h-[30px] gap-[8px]">
                    <dt className="flex-1 text-[13px] font-[500] text-desk-text">
                      {s.description}
                    </dt>
                    <dd className="flex items-center gap-[4px]">
                      {s.sequence ? (
                        s.keys.map((k, i) => (
                          <Fragment key={i}>
                            {i > 0 && (
                              <span className="text-[11px] text-desk-muted">
                                {t('desk_then', 'then')}
                              </span>
                            )}
                            <DeskKbd keys={[k]} />
                          </Fragment>
                        ))
                      ) : (
                        <DeskKbd keys={s.keys} />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
      <p className="pt-[20px] text-[12px] font-[500] text-desk-muted">
        {t(
          'desk_shortcuts_typing',
          'Shortcuts don’t fire while you’re typing, except the ones made for the editor.'
        )}
      </p>
    </DeskDialog>
  );
};
