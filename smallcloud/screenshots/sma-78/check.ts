// SMA-78 local run: ComposeSlotsService against a real Postgres through the
// real Prisma client (no mocks). See local-run.md for how to run it.
import 'reflect-metadata';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  PrismaRepository,
  PrismaService,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { ComposeSlotsRepository } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.repository';
import { ComposeSlotsService } from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (detail !== undefined) {
    console.log(`      ${JSON.stringify(detail)}`);
  }
};

const refusal = async (fn: () => unknown) => {
  try {
    await fn();
    return undefined;
  } catch (err) {
    if (err instanceof UnprocessableEntityException) {
      return { status: err.getStatus(), body: err.getResponse() };
    }
    throw err;
  }
};

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  const slots = new ComposeSlotsService(
    new ComposeSlotsRepository(new PrismaRepository<'post'>(prisma))
  );

  const org = await prisma.organization.create({
    data: { name: 'sma78 org' },
  });
  const channel = (name: string) =>
    prisma.integration.create({
      data: {
        organizationId: org.id,
        internalId: `sma78-${name}`,
        name,
        providerIdentifier: 'x',
        type: 'social',
        token: 'not-a-token',
      },
    });
  const x = await channel('x-main');
  const other = await channel('x-other');
  const post = (
    integrationId: string,
    publishDate: Date,
    extra: Record<string, unknown> = {}
  ) =>
    prisma.post.create({
      data: {
        organizationId: org.id,
        integrationId,
        publishDate,
        content: 'sma78',
        group: `sma78-${Math.random()}`,
        ...extra,
      },
    });

  console.log('== slotsForDay (fixed now: 2026-10-01)');
  const early = new Date('2026-10-01T00:00:00Z');
  for (const date of [
    '2026-10-31',
    '2026-11-01',
    '2026-11-02',
    '2027-03-13',
    '2027-03-14',
    '2027-03-15',
  ]) {
    console.log(
      `      ${date}: ${slots
        .slotsForDay(date, early)
        .map((s) => `${s.time} ET=${s.slot.toISOString()}`)
        .join(', ')}`
    );
  }
  check(
    'Sun 2026-11-01 10:00 ET is 15:00Z (EST), Sat 10-31 is 14:00Z (EDT)',
    slots.slotsForDay('2026-11-01', early)[0].slot.toISOString() ===
      '2026-11-01T15:00:00.000Z' &&
      slots.slotsForDay('2026-10-31', early)[0].slot.toISOString() ===
        '2026-10-31T14:00:00.000Z'
  );
  check(
    'Sun 2027-03-14 10:00 ET is 14:00Z (EDT), Sat 03-13 is 15:00Z (EST)',
    slots.slotsForDay('2027-03-14', early)[0].slot.toISOString() ===
      '2027-03-14T14:00:00.000Z' &&
      slots.slotsForDay('2027-03-13', early)[0].slot.toISOString() ===
        '2027-03-13T15:00:00.000Z'
  );

  console.log('== past slots (real clock)');
  const now = new Date();
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
  }).format(now);
  const left = slots.slotsForDay(today, now);
  check(
    `today (${today} ET) lists only slots after now (${now.toISOString()})`,
    left.every((s) => s.slot > now),
    left.map((s) => s.time)
  );
  const past = await refusal(() =>
    slots.resolveSlot('2026-12-01', '08:30', now)
  );
  check('resolveSlot refuses a past slot with a 422', past?.status === 422, past);

  console.log('== jitter (10,000 real Math.random draws)');
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 10000; i++) {
    const r = slots.resolveSlot('2026-12-13', '13:00', early);
    const d = (r.publishDate.getTime() - r.slot.getTime()) / 1000;
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  check('every publish time is 3:00 to 17:59 after the slot', min >= 180 && max <= 1079, {
    minSeconds: min,
    maxSeconds: max,
  });

  console.log('== free-slot check (Sun 2026-12-13, Postgres)');
  const one = slots.resolveSlot('2026-12-13', '13:00', early);
  console.log(
    `      13:00 ET resolved: slot ${one.slot.toISOString()}, publish ${one.publishDate.toISOString()}`
  );
  check(
    'empty slot is free',
    (await refusal(() => slots.checkSlotFree(org.id, x.id, one.slot))) ===
      undefined
  );
  const taken = await post(x.id, one.publishDate);
  const busy = await refusal(() =>
    slots.checkSlotFree(org.id, x.id, one.slot)
  );
  check(
    'a post at the jittered time takes the slot: 422 naming it, ET and UTC',
    busy?.status === 422 &&
      (busy.body as { postId: string }).postId === taken.id,
    busy
  );
  check(
    'the same slot on another channel is free',
    (await refusal(() => slots.checkSlotFree(org.id, other.id, one.slot))) ===
      undefined
  );
  check(
    'the post itself is ignored when moving it (ignorePostId)',
    (await refusal(() =>
      slots.checkSlotFree(org.id, x.id, one.slot, taken.id)
    )) === undefined
  );

  const four = slots.resolveSlot('2026-12-13', '16:00', early);
  const reply = await post(x.id, four.publishDate);
  await prisma.postReview.create({
    data: {
      postId: reply.id,
      organizationId: org.id,
      variants: '{}',
      originalText: 'reply',
      plannedSlot: four.slot,
      card: JSON.stringify({ kind: 'reply' }),
    },
  });
  check(
    'a reply card in the slot does not take it',
    (await refusal(() => slots.checkSlotFree(org.id, x.id, four.slot))) ===
      undefined
  );

  const eight = slots.resolveSlot('2026-12-13', '20:00', early);
  const parent = await post(x.id, new Date('2026-12-10T12:00:00Z'));
  await post(x.id, eight.publishDate, { parentPostId: parent.id });
  check(
    'a thread reply (post with a parent) in the slot does not take it',
    (await refusal(() => slots.checkSlotFree(org.id, x.id, eight.slot))) ===
      undefined
  );

  const ten = slots.resolveSlot('2026-12-13', '10:00', early);
  await post(x.id, ten.publishDate, { deletedAt: new Date() });
  check(
    'a deleted post in the slot does not take it',
    (await refusal(() => slots.checkSlotFree(org.id, x.id, ten.slot))) ===
      undefined
  );

  // Monday 2026-12-14 slots: 08:30 ET = 13:30Z, 10:30 ET = 15:30Z
  const mon = slots.slotsForDay('2026-12-14', early);
  await post(x.id, new Date(mon[0].slot.getTime() - 1000));
  await post(x.id, new Date(mon[1].slot.getTime() + 18 * 60 * 1000));
  check(
    'a post 1s before the slot, or 18:00 after it, is outside it',
    (await refusal(() => slots.checkSlotFree(org.id, x.id, mon[0].slot))) ===
      undefined &&
      (await refusal(() => slots.checkSlotFree(org.id, x.id, mon[1].slot))) ===
        undefined
  );
  const edge = await post(x.id, new Date(mon[2].slot.getTime() + 1079 * 1000));
  const edgeBusy = await refusal(() =>
    slots.checkSlotFree(org.id, x.id, mon[2].slot)
  );
  check(
    'a post 17:59 after the slot takes it',
    (edgeBusy?.body as { postId?: string })?.postId === edge.id,
    edgeBusy
  );

  await prisma.$disconnect();
  console.log(failures ? `${failures} FAILED` : 'ALL PASSED');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
