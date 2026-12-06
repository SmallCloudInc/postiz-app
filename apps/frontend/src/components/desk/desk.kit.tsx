'use client';

import { FC, ReactNode, useCallback, useState } from 'react';
import { DeskPage } from '@gitroom/frontend/components/desk/desk.shell';
import { DeskButton } from '@gitroom/frontend/components/desk/ui/button';
import { DeskIconButton } from '@gitroom/frontend/components/desk/ui/icon.button';
import { DeskInput } from '@gitroom/frontend/components/desk/ui/input';
import { DeskAutosizeTextarea } from '@gitroom/frontend/components/desk/ui/autosize.textarea';
import {
  DeskMenuItem,
  DeskMenuSeparator,
  DeskPopover,
} from '@gitroom/frontend/components/desk/ui/popover';
import { DeskDialog } from '@gitroom/frontend/components/desk/ui/dialog';
import { DeskTooltip } from '@gitroom/frontend/components/desk/ui/tooltip';
import { DeskTabs } from '@gitroom/frontend/components/desk/ui/tabs';
import { DeskBadge, DeskChip } from '@gitroom/frontend/components/desk/ui/chip';
import { DeskCard, DeskListRow } from '@gitroom/frontend/components/desk/ui/card';
import { DeskAvatar } from '@gitroom/frontend/components/desk/ui/avatar';
import { DeskKbd } from '@gitroom/frontend/components/desk/ui/kbd';
import {
  DeskEmptyState,
  DeskProgressBar,
  DeskSkeleton,
} from '@gitroom/frontend/components/desk/ui/feedback';
import { useDeskToast } from '@gitroom/frontend/components/desk/ui/toast';
import { DeskIcon } from '@gitroom/frontend/components/desk/desk.icons';
import { DeskMediaPicker } from '@gitroom/frontend/components/desk/media/desk.media.picker';
import { DeskMediaItem } from '@gitroom/frontend/components/desk/media/desk.media.grid';
import {
  useDeskShortcut,
  useDeskShortcutScope,
} from '@gitroom/frontend/components/desk/shortcuts/desk.shortcuts';

// /desk-kit: every desk component on one page (development only). Copy here
// is sample content for developers, so it isn't translated.

const Section: FC<{ title: string; top?: boolean; children: ReactNode }> = ({
  title,
  top,
  children,
}) => (
  <section aria-label={title} className="flex flex-col gap-[12px]">
    <h2 className="text-[12px] font-[700] tracking-[0.04em] uppercase text-desk-muted">
      {title}
    </h2>
    <div className={`flex flex-wrap gap-[12px] ${top ? 'items-start' : 'items-center'}`}>
      {children}
    </div>
  </section>
);

const swatches = [
  'bg', 'surface', 'subtle', 'border', 'text', 'muted', 'faint', 'accent',
  'accent-soft', 'success', 'warning', 'danger',
];

// Shows the editor scope: ⌘↵ fires while typing because it opts in, and
// only while the textarea has focus.
const EditorDemo: FC = () => {
  const toast = useDeskToast();
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState('Type here, then press ⌘↵. Press g then q: nothing happens while you type.');
  useDeskShortcutScope('editor', focused);
  const send = useCallback(() => toast.success('Editor shortcut fired'), [toast]);
  useDeskShortcut('mod+enter', send, {
    description: 'Send (editor demo)',
    group: 'editor',
    scope: 'editor',
    allowInInputs: true,
  });
  return (
    <DeskAutosizeTextarea
      aria-label="Editor demo"
      tone="editor"
      minRows={2}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  );
};

// The media picker as Write will use it: open it, pick, and the chosen
// media come back in the order they were picked.
const MediaPickerDemo: FC = () => {
  const [open, setOpen] = useState(false);
  const [media, setMedia] = useState<DeskMediaItem[]>([]);
  return (
    <>
      <DeskButton onClick={() => setOpen(true)}>Add image</DeskButton>
      {media.map((m) => (
        <img
          key={m.id}
          src={m.path}
          alt={m.alt || ''}
          data-testid="picked-media"
          className="w-[64px] h-[64px] rounded-[8px] object-cover shadow-[0_0_0_1px_var(--desk-border)]"
        />
      ))}
      <DeskMediaPicker
        open={open}
        onClose={() => setOpen(false)}
        onSelect={setMedia}
        limitHint="up to 4 images or 1 video on X"
      />
    </>
  );
};

export const DeskKit: FC = () => {
  const toast = useDeskToast();
  const [tab, setTab] = useState<'preview' | 'context' | 'history'>('preview');
  const [segment, setSegment] = useState<'drafts' | 'queue' | 'posted'>('drafts');
  const [chip, setChip] = useState('all');
  const [dialog, setDialog] = useState(false);
  const [name, setName] = useState('viper_fx');

  return (
    <DeskPage
      title="Desk kit"
      width={880}
      rail={
        <div className="flex flex-col gap-[6px] pt-[12px] mt-[8px] border-t border-desk-border">
          <DeskTabs
            label="Rail list"
            variant="segmented"
            value={segment}
            onChange={setSegment}
            items={[
              { value: 'drafts', label: 'Drafts' },
              { value: 'queue', label: 'Queue' },
              { value: 'posted', label: 'Posted' },
            ]}
          />
          <p className="px-[10px] pt-[4px] text-[12px] font-[500] text-desk-muted">
            Rail slot: Write fills this with its drafts.
          </p>
        </div>
      }
      panel={
        <>
          <h2 className="text-[13px] font-[600] text-desk-muted">Right panel</h2>
          <DeskCard>
            <p className="text-[14px] leading-[21px]">
              Preview and context live here. Hide it with ] or focus mode.
            </p>
          </DeskCard>
        </>
      }
    >
      <div className="flex flex-col gap-[36px]">
        <div className="flex flex-col gap-[6px]">
          <h2 className="text-[28px] font-[700] tracking-[-0.02em]">Desk components</h2>
          <p className="text-[14px] text-desk-muted">
            components/desk/ui · tokens in app/desk.scss · Paper file “Postiz desk”
          </p>
        </div>

        <Section title="Colour tokens">
          {swatches.map((s) => (
            <div key={s} className="w-[120px] flex flex-col gap-[6px]">
              <div
                className="h-[48px] rounded-[10px] shadow-[inset_0_0_0_1px_var(--desk-border)]"
                style={{ background: `var(--desk-${s})` }}
              />
              <span className="text-[12px] font-[600]">desk-{s}</span>
            </div>
          ))}
        </Section>

        <Section title="Type scale">
          <div className="flex flex-col gap-[8px]">
            <span className="text-[36px] font-[700] tracking-[-0.02em]">Week of December 6</span>
            <span className="text-[28px] font-[700] tracking-[-0.02em]">Up next</span>
            <span className="text-[22px] font-[700]">Delete launch-hero.png?</span>
            <span className="text-[18px] leading-[30px]">Shipped our review board this week.</span>
            <span className="text-[16px] font-[600]">Lesson one: the agent is good at volume</span>
            <span className="text-[14px]">Body text and list rows</span>
            <span className="text-[13px] font-[600]">Buttons and labels</span>
            <span className="text-[12px] font-[700] tracking-[0.04em] uppercase">Section label</span>
          </div>
        </Section>

        <Section title="Button">
          <DeskButton variant="primary">Schedule</DeskButton>
          <DeskButton>Publish</DeskButton>
          <DeskButton variant="ghost">Save draft</DeskButton>
          <DeskButton variant="danger">Delete file</DeskButton>
          <DeskButton size="sm">Small</DeskButton>
          <DeskButton variant="primary" size="lg">Large</DeskButton>
          <DeskButton variant="primary" disabled>Disabled</DeskButton>
          <DeskButton variant="primary" loading>Saving…</DeskButton>
        </Section>

        <Section title="IconButton · Tooltip">
          <DeskTooltip content="Preview" shortcut="⌘P">
            <DeskIconButton icon="panel" label="Preview" />
          </DeskTooltip>
          <DeskIconButton icon="settings" label="Settings" bordered />
          <DeskIconButton icon="focus" label="Focus mode" active />
        </Section>

        <Section title="Input · AutosizeTextarea" top>
          <DeskInput
            className="w-[260px]"
            label="Handle"
            value={name}
            onChange={(e) => setName(e.target.value)}
            hint="Without the @"
          />
          <DeskInput
            className="w-[260px]"
            label="Search"
            placeholder="Search media…"
            leading={<DeskIcon name="research" />}
          />
          <DeskInput className="w-[260px]" label="Error" defaultValue="@@bad" error="Use letters, numbers and _" />
          <div className="w-full max-w-[560px]">
            <EditorDemo />
          </div>
        </Section>

        <Section title="Tabs · Segmented · Chip · Badge">
          <DeskTabs
            label="Panel"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'preview', label: 'Preview' },
              { value: 'context', label: 'Context' },
              { value: 'history', label: 'History' },
            ]}
          />
          <DeskTabs
            label="Drafts"
            variant="segmented"
            value={segment}
            onChange={setSegment}
            items={[
              { value: 'drafts', label: 'Drafts' },
              { value: 'queue', label: 'Queue' },
              { value: 'posted', label: 'Posted' },
            ]}
          />
          {['all', 'uploaded', 'generated'].map((c) => (
            <DeskChip key={c} selected={chip === c} onClick={() => setChip(c)}>
              {c === 'generated' ? '✦ Generated' : c[0].toUpperCase() + c.slice(1)}
            </DeskChip>
          ))}
          <DeskBadge tone="accent">Scheduled</DeskBadge>
          <DeskBadge tone="warning">Review</DeskBadge>
          <DeskBadge tone="success">Posted</DeskBadge>
          <DeskBadge tone="danger">Failed</DeskBadge>
          <DeskBadge>Draft</DeskBadge>
        </Section>

        <Section title="Card · ListRow · Avatar · Kbd">
          <DeskCard className="w-[240px] flex flex-col gap-[6px]">
            <span className="text-[13px] font-[600] text-desk-muted">Impressions</span>
            <span className="text-[28px] font-[700]">54.86K</span>
          </DeskCard>
          <div className="w-[380px]">
            <DeskListRow
              leading={<DeskAvatar name="Ada Kim" />}
              title="Ada Kim"
              description="How are you deciding which drafts go out?"
              trailing="12m"
              onClick={() => toast.success('Row opened')}
            />
          </div>
          <DeskAvatar name="viper_fx" size={24} />
          <DeskAvatar name="viper_fx" size={32} />
          <DeskAvatar name="viper_fx" size={40} />
          <DeskKbd keys={['mod', 'k']} />
          <DeskKbd keys={['g']} />
        </Section>

        <Section title="Menu · Popover · Dialog">
          <DeskPopover
            role="menu"
            trigger={(props) => (
              <DeskButton {...props}>
                Post actions <DeskIcon name="chevron" size={14} />
              </DeskButton>
            )}
          >
            <DeskMenuItem onSelect={() => toast.success('Edit')}>Edit</DeskMenuItem>
            <DeskMenuItem onSelect={() => toast.success('Duplicate')}>Duplicate</DeskMenuItem>
            <DeskMenuItem trailing={<DeskKbd keys={['m']} />}>Move to slot…</DeskMenuItem>
            <DeskMenuSeparator />
            <DeskMenuItem danger onSelect={() => toast.warning('Unscheduled')}>
              Unschedule
            </DeskMenuItem>
          </DeskPopover>
          <DeskPopover
            align="end"
            trigger={(props) => <DeskButton {...props}>Popover</DeskButton>}
          >
            <div className="p-[8px] w-[240px] flex flex-col gap-[6px]">
              <span className="text-[12px] font-[700] uppercase tracking-[0.04em] text-desk-muted">
                Next free slot
              </span>
              <span className="text-[14px] font-[700]">Tue Dec 8 · 10:30 AM</span>
            </div>
          </DeskPopover>
          <DeskButton variant="danger" onClick={() => setDialog(true)}>
            Open dialog
          </DeskButton>
          <DeskDialog
            open={dialog}
            onClose={() => setDialog(false)}
            role="alertdialog"
            title="Discard this draft?"
            description="Your text and image go with it."
            footer={
              <>
                <DeskButton size="sm" onClick={() => setDialog(false)}>Cancel</DeskButton>
                <DeskButton
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setDialog(false);
                    toast.warning('Draft discarded');
                  }}
                >
                  Discard
                </DeskButton>
              </>
            }
          />
        </Section>

        <Section title="Media picker">
          <MediaPickerDemo />
        </Section>

        <Section title="Progress · Skeleton · EmptyState · Toast">
          <div className="w-[240px]">
            <DeskProgressBar label="Uploading" value={62} showValue />
          </div>
          <DeskSkeleton className="w-[240px]" lines={3} />
          <DeskEmptyState
            title="Nothing in the queue"
            description="Write a draft, then drop it on a slot."
            action={<DeskButton size="sm">New draft</DeskButton>}
          />
          <DeskButton
            onClick={() =>
              toast.success('Scheduled for Tue 10:34 AM', {
                label: 'Undo',
                run: () => toast.warning('Unscheduled'),
              })
            }
          >
            Show a toast
          </DeskButton>
        </Section>
      </div>
    </DeskPage>
  );
};
