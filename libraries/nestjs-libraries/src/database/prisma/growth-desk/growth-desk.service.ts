import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { validate, ValidationError } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  GrowthDeskRepository,
  ResearchPush,
} from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.repository';
import { GetResearchDto } from '@gitroom/nestjs-libraries/dtos/research/get.research.dto';
import {
  RESEARCH_ITEM_DTOS,
  RESEARCH_KINDS,
  RESEARCH_STATUSES,
  RESEARCH_TEXT_FIELDS,
  ResearchKind,
  ResearchStatus,
} from '@gitroom/nestjs-libraries/dtos/research/research.item.dto';
import { GetWeeklyReviewDto } from '@gitroom/nestjs-libraries/dtos/weekly-reviews/get.weekly.review.dto';
import { PutVerifiedDto } from '@gitroom/nestjs-libraries/dtos/weekly-reviews/put.verified.dto';
import { PutWeeklyReviewDto } from '@gitroom/nestjs-libraries/dtos/weekly-reviews/put.weekly.review.dto';
import { REVIEW_REPLY_SETTING } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';

dayjs.extend(utc);
dayjs.extend(timezone);

// the growth desk's days are ET days, as the review board's
const DESK_TIMEZONE = 'America/Toronto';
// items an ET day holds per kind, every status counted
const RESEARCH_CAPS: Record<ResearchKind, number> = { post: 15, reply: 8 };
// items one push can hold
const RESEARCH_PUSH_MAX = 50;
// an item's stored payload, as JSON
const RESEARCH_PAYLOAD_MAX = 8000;
// items per page of a research read
const RESEARCH_PAGE_SIZE = 100;
// the source post's metrics: names and counts
const METRICS_MAX_KEYS = 20;
const METRIC_NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
// a week's review payload, as JSON
const WEEKLY_PAYLOAD_MAX = 64000;
// the verified* fields are entered on the Weekly page only, the API key's
// weekly push can't send them
const WEEKLY_VERIFIED_FIELDS = [
  'verifiedImpressions',
  'verifiedFollowers',
  'verifiedAsOf',
];
// fields that say which item it is; a PATCH can't change them
const RESEARCH_IDENTITY_FIELDS: Record<ResearchKind, string[]> = {
  post: ['kind', 'date', 'integrationId', 'sourcePostId'],
  reply: ['kind', 'date', 'integrationId', 'targetPostId'],
};

// one problem in a request; index is the item's place in the array, or null
// for the request itself
type DeskError = { index: number | null; message: string };
type ResearchRow = NonNullable<
  Awaited<ReturnType<GrowthDeskRepository['getResearchItem']>>
>;
type WeeklyRow = NonNullable<
  Awaited<ReturnType<GrowthDeskRepository['getWeeklyReview']>>
>;

// The growth desk (SmallCloud): research items Social pushes for an ET day
// and the weekly reviews, for the one channel set in
// GROWTH_DESK_INTEGRATION_ID. Every request is checked in full before
// anything is written, and refused with one 422 that lists every problem.
@Injectable()
export class GrowthDeskService {
  constructor(private _growthDeskRepository: GrowthDeskRepository) {}

  // Creates or updates research items. An item is known by its kind, source
  // post (targetPostId for a reply) and ET day: pushing it again updates it
  // while it is new; a used or dismissed one is left as it is and listed in
  // skipped. Sending the same request twice gives the same rows.
  async pushResearch(orgId: string, body: unknown) {
    const errors: DeskError[] = [];
    const items: (ResearchPush & { index: number })[] = [];

    if (!Array.isArray(body)) {
      errors.push({
        index: null,
        message: 'The body must be an array of items',
      });
    } else if (!body.length) {
      errors.push({ index: null, message: 'Nothing to push' });
    } else if (body.length > RESEARCH_PUSH_MAX) {
      errors.push({
        index: null,
        message: `${body.length} items, at most ${RESEARCH_PUSH_MAX} can be pushed at once`,
      });
    }

    const integration = await this.deskIntegration(orgId, errors, []);

    if (Array.isArray(body) && body.length <= RESEARCH_PUSH_MAX) {
      // an item is known by its kind, ET day and source post
      const seen = new Map<string, number>();
      for (const [index, raw] of body.entries()) {
        const { item, problems } = await this.checkResearchItem(raw);
        if (this.isObject(raw)) {
          const channel = this.notDeskChannel(raw.integrationId);
          if (channel) {
            problems.unshift(channel);
          }
          const source =
            raw.kind === 'reply' ? raw.targetPostId : raw.sourcePostId;
          const key = [raw.kind, raw.date, source];
          if (key.every((part) => typeof part === 'string')) {
            const first = seen.get(key.join('|'));
            if (first !== undefined) {
              problems.push(
                `The same ${raw.kind} as items[${first}] (${source} on ${raw.date})`
              );
            } else {
              seen.set(key.join('|'), index);
            }
          }
        }
        problems.forEach((message) => errors.push({ index, message }));
        if (item && !problems.length) {
          items.push({ ...item, index });
        }
      }
    }
    this.refuse(errors);

    const { results, overCap } = await this._growthDeskRepository.pushResearch(
      orgId,
      integration!,
      items.map(({ index, ...item }) => item),
      RESEARCH_CAPS
    );
    this.refuse(
      overCap.map(({ boardDate, kind, count, cap }) => ({
        index: null,
        message: `${boardDate} would have ${count} ${kind} items, an ET day holds at most ${cap} (every status counted); nothing was written`,
      }))
    );

    const rows = await this._growthDeskRepository.getResearchItems(
      orgId,
      results.map((r) => r.id)
    );
    const row = (id: string) => rows.find((r) => r.id === id)!;
    return {
      items: results
        .filter((r) => r.result !== 'skipped')
        .map((r) => ({ result: r.result, ...this.researchItem(row(r.id)) })),
      skipped: results.flatMap((r, index) =>
        r.result === 'skipped'
          ? [
              {
                index,
                id: r.id,
                kind: row(r.id).kind,
                date: row(r.id).boardDate,
                sourcePostId: row(r.id).sourcePostId,
                status: r.status,
                reason: `It is ${r.status}, only a new item is updated`,
              },
            ]
          : []
      ),
    };
  }

  // a page of the desk channel's items, newest day first; keep reading until
  // nextCursor is null
  async getResearch(orgId: string, query: GetResearchDto) {
    const errors: DeskError[] = [];
    const integration = await this.deskIntegration(
      orgId,
      errors,
      query.integrationId ? [query.integrationId] : []
    );
    if (query.date && !this.isDate(query.date)) {
      errors.push({ index: null, message: `Invalid date ${query.date}` });
    }
    const cursor = query.cursor ? this.fromCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      errors.push({
        index: null,
        message: 'Invalid cursor, pass the nextCursor of the previous page',
      });
    }
    this.refuse(errors);

    const rows = await this._growthDeskRepository.getResearchPage(
      orgId,
      integration!,
      { boardDate: query.date, kind: query.kind, status: query.status },
      RESEARCH_PAGE_SIZE + 1,
      cursor
    );
    const page = rows.slice(0, RESEARCH_PAGE_SIZE);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => this.researchItem(row)),
      nextCursor:
        rows.length > RESEARCH_PAGE_SIZE && last ? this.toCursor(last) : null,
    };
  }

  async getResearchItem(orgId: string, id: string) {
    return this.researchItem(await this.findResearch(orgId, id));
  }

  // Changes an item: its status (new, used or dismissed, with the post it
  // became when used) and, while it is new, its fields. Which item it is
  // (kind, date, source post, channel) can't change. The write is
  // conditional on the item as it was read: a change made in between is a
  // 409 and nothing is written.
  // The API key (Social) changes only a new item: once he has used or
  // dismissed it, only his session (the desk pages) can change it, back to
  // new included.
  async updateResearch(
    orgId: string,
    id: string,
    body: unknown,
    from: 'api' | 'session'
  ) {
    const current = await this.findResearch(orgId, id);
    const errors: DeskError[] = [];
    const refuse = (message: string) => errors.push({ index: null, message });
    const kind = current.kind as ResearchKind;
    const payload = this.parse<Record<string, unknown>>(current.payload, {});

    if (!this.isObject(body)) {
      refuse('The body must be an object');
      this.refuse(errors);
    }
    const { status, usedPostId, ...fields } = body as Record<string, unknown>;
    if (
      status === undefined &&
      usedPostId === undefined &&
      !Object.keys(fields).length
    ) {
      refuse('Nothing to change');
    }
    if (
      status !== undefined &&
      !RESEARCH_STATUSES.includes(status as ResearchStatus)
    ) {
      refuse(`status must be one of ${RESEARCH_STATUSES.join(', ')}`);
    }
    if (from === 'api' && current.status !== 'new') {
      refuse(
        `Research item ${id} is ${current.status}: he decided it on the desk, the API changes only a new item`
      );
    }
    if (from === 'session' && current.status === 'used') {
      await this.guardAnswered(orgId, current.usedPostId);
    }
    const nextStatus = (status ?? current.status) as ResearchStatus;
    if (
      usedPostId !== undefined &&
      usedPostId !== null &&
      (typeof usedPostId !== 'string' || !usedPostId)
    ) {
      refuse('usedPostId must be a post id');
    } else if (typeof usedPostId === 'string' && nextStatus !== 'used') {
      refuse('usedPostId is set only with status used');
    } else if (typeof usedPostId === 'string') {
      if (!(await this._growthDeskRepository.getPost(orgId, usedPostId))) {
        refuse(`Post ${usedPostId} was not found`);
      }
    }

    const identity = {
      kind,
      date: current.boardDate,
      integrationId: current.integrationId,
      [kind === 'post' ? 'sourcePostId' : 'targetPostId']: current.sourcePostId,
    } as Record<string, unknown>;
    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (RESEARCH_IDENTITY_FIELDS[kind].includes(key)) {
        if (value !== identity[key]) {
          refuse(`${key} can't be changed, push a new item instead`);
        }
      } else {
        changes[key] = value;
      }
    }
    if (Object.keys(changes).length && current.status !== 'new') {
      refuse(
        `Only a new item's fields can be changed, this one is ${current.status}`
      );
    }

    let nextPayload = current.payload;
    if (Object.keys(changes).length) {
      // null clears an optional field
      const merged = { ...payload, ...changes, ...identity };
      for (const key of Object.keys(merged)) {
        if (merged[key] === null) {
          delete merged[key];
        }
      }
      // its day can't change, so a day that has passed is fine here
      const { item, problems } = await this.checkResearchItem(merged, false);
      problems.forEach(refuse);
      if (item) {
        nextPayload = item.payload;
      }
    }
    this.refuse(errors);

    const written = await this._growthDeskRepository.updateResearchItem(
      orgId,
      id,
      current,
      {
        status: nextStatus,
        payload: nextPayload,
        usedPostId:
          nextStatus !== 'used'
            ? null
            : typeof usedPostId === 'string'
            ? usedPostId
            : current.usedPostId,
      }
    );
    if (!written) {
      throw new ConflictException(
        `Research item ${id} changed while it was being updated, read it again`
      );
    }
    return this.getResearchItem(orgId, id);
  }

  // An item whose reply is queued or published (SMA-84, SMA-103) is changed
  // on the Replies page only: a Research or Write tab opened before the reply
  // would otherwise unlink it, and it could no longer be cancelled there.
  private async guardAnswered(orgId: string, usedPostId: string | null) {
    const post = usedPostId
      ? await this._growthDeskRepository.getPost(orgId, usedPostId)
      : null;
    if (
      post &&
      ['QUEUE', 'PUBLISHED'].includes(post.state) &&
      this.parse<Record<string, unknown>>(post.settings, {})[
        REVIEW_REPLY_SETTING
      ]
    ) {
      throw new ConflictException(
        'You already replied to this post, see the Replies page'
      );
    }
  }

  // Moves a reply item to another status (SMA-84) in one conditional write:
  // only when it is as the caller read it, so of two presses at the same
  // moment one goes on and the other is a 409. Returns the item as it is now,
  // for the caller's next move.
  async moveReply(
    orgId: string,
    read: { id: string; status: string; updatedAt: Date },
    status: ResearchStatus,
    usedPostId: string | null = null
  ) {
    const current = await this.findResearch(orgId, read.id);
    if (
      current.status !== read.status ||
      current.updatedAt.getTime() !== read.updatedAt.getTime() ||
      !(await this._growthDeskRepository.updateResearchItem(
        orgId,
        read.id,
        current,
        { status, payload: current.payload, usedPostId }
      ))
    ) {
      throw new ConflictException('This thread changed, reload the page');
    }
    return this.getResearchItem(orgId, read.id);
  }

  // only while it is new: a used or dismissed item stays as a record
  async deleteResearch(orgId: string, id: string) {
    const current = await this.findResearch(orgId, id);
    if (current.status !== 'new') {
      throw new UnprocessableEntityException(
        `Research item ${id} is ${current.status}, only a new item can be deleted`
      );
    }
    if (!(await this._growthDeskRepository.deleteNewResearchItem(orgId, id))) {
      throw new ConflictException(
        `Research item ${id} changed while it was being deleted, read it again`
      );
    }
    return { id, deleted: true };
  }

  // Social's push of a week's review: writes payload only. The verified*
  // fields the Weekly page entered are kept, and the API can't send them.
  async putWeeklyReview(orgId: string, weekStart: string, body: unknown) {
    const errors: DeskError[] = [];
    const refuse = (message: string) => errors.push({ index: null, message });
    this.checkWeekStart(weekStart, refuse);
    const fields = this.isObject(body) ? { ...body } : {};
    if (!this.isObject(body)) {
      refuse('The body must be an object with payload');
    } else {
      for (const key of WEEKLY_VERIFIED_FIELDS.filter((k) => k in fields)) {
        refuse(`${key} is entered on the Weekly page, the API can't set it`);
        delete fields[key];
      }
      const instance = plainToInstance(PutWeeklyReviewDto, fields, {
        enableImplicitConversion: false,
      });
      const problems = this.validationMessages(
        await validate(instance as object, {
          whitelist: true,
          forbidNonWhitelisted: true,
          stopAtFirstError: true,
        }),
        'weekly review'
      );
      problems.forEach(refuse);
      if (
        !problems.length &&
        JSON.stringify(fields.payload).length > WEEKLY_PAYLOAD_MAX
      ) {
        refuse(`payload is over ${WEEKLY_PAYLOAD_MAX} characters as JSON`);
      }
    }
    const integration = await this.deskIntegration(
      orgId,
      errors,
      typeof fields.integrationId === 'string' ? [fields.integrationId] : []
    );
    this.refuse(errors);

    return this.weeklyReview(
      await this._growthDeskRepository.putWeeklyPayload(
        orgId,
        integration!,
        weekStart,
        JSON.stringify(fields.payload)
      )
    );
  }

  // What the Weekly page shows whichever week is open: the newest week with
  // a review, and every verified snapshot (a week without a row is a 404 on
  // getWeeklyReview, and still shows his progress).
  async getWeeklyOverview(orgId: string) {
    const integration = await this.deskChannel(orgId);
    const [latest, verifiedSnapshots] = await Promise.all([
      this._growthDeskRepository.getLatestReviewedWeek(orgId, integration),
      this.getVerifiedSnapshots(orgId, integration),
    ]);
    return { latestReview: latest?.weekStart || null, verifiedSnapshots };
  }

  // the week's review with the verified figures he entered that week, and
  // every week's as verifiedSnapshots, so Social can track its pace. X's
  // figure is a rolling window: snapshots are compared, never added up.
  async getWeeklyReview(
    orgId: string,
    weekStart: string,
    query: GetWeeklyReviewDto
  ) {
    const errors: DeskError[] = [];
    this.checkWeekStart(weekStart, (message) =>
      errors.push({ index: null, message })
    );
    const integration = await this.deskIntegration(
      orgId,
      errors,
      query.integrationId ? [query.integrationId] : []
    );
    this.refuse(errors);

    const review = await this._growthDeskRepository.getWeeklyReview(
      orgId,
      integration!,
      weekStart
    );
    if (!review) {
      throw new NotFoundException(
        `No weekly review for the week of ${weekStart}`
      );
    }
    return {
      ...this.weeklyReview(review),
      verifiedSnapshots: await this.getVerifiedSnapshots(orgId, integration!),
    };
  }

  // the verified box on the Weekly page: writes the verified* fields only,
  // and never the payload Social pushed
  async putWeeklyVerified(
    orgId: string,
    weekStart: string,
    body: PutVerifiedDto
  ) {
    const errors: DeskError[] = [];
    const refuse = (message: string) => errors.push({ index: null, message });
    this.checkWeekStart(weekStart, refuse);
    if (
      body.verifiedImpressions === undefined &&
      body.verifiedFollowers === undefined
    ) {
      refuse('Send verifiedImpressions, verifiedFollowers or both');
    }
    const asOf = body.verifiedAsOf ? new Date(body.verifiedAsOf) : new Date();
    if (asOf.getTime() > Date.now() + 60000) {
      refuse('verifiedAsOf is in the future');
    }
    const integration = await this.deskIntegration(orgId, errors, []);
    this.refuse(errors);

    return this.weeklyReview(
      await this._growthDeskRepository.putWeeklyVerified(
        orgId,
        integration!,
        weekStart,
        {
          ...(body.verifiedImpressions !== undefined
            ? { verifiedImpressions: body.verifiedImpressions }
            : {}),
          ...(body.verifiedFollowers !== undefined
            ? { verifiedFollowers: body.verifiedFollowers }
            : {}),
          verifiedAsOf: asOf,
        }
      )
    );
  }

  // the verified figures over time, for Insights (SMA-89)
  getVerifiedSnapshots(orgId: string, integrationId: string) {
    return this._growthDeskRepository.getVerifiedSnapshots(
      orgId,
      integrationId
    );
  }

  // The desk's channel for its session routes (compose and queue, SMA-79):
  // its id, or the same 422 as the research routes when it isn't set up.
  async deskChannel(orgId: string) {
    const errors: DeskError[] = [];
    const id = await this.deskIntegration(orgId, errors, []);
    this.refuse(errors);
    return id!;
  }

  // The desk channel's id, or null when it isn't set up. For the rail, which
  // shows it on every page and must not fail when it's missing.
  async findDeskChannel(orgId: string) {
    return (await this.deskIntegration(orgId, [], [])) || null;
  }

  // The channel the growth desk works for, GROWTH_DESK_INTEGRATION_ID. A
  // request naming any other channel is refused, so only that one account
  // gets research and reviews. Returns its id, or undefined with the problem
  // added to errors.
  private async deskIntegration(
    orgId: string,
    errors: DeskError[],
    requested: unknown[]
  ) {
    const id = process.env.GROWTH_DESK_INTEGRATION_ID;
    if (!id) {
      errors.push({
        index: null,
        message:
          'The growth desk has no channel: GROWTH_DESK_INTEGRATION_ID is not set',
      });
      return undefined;
    }
    for (const other of requested) {
      const message = this.notDeskChannel(other);
      if (message) {
        errors.push({ index: null, message });
      }
    }
    const integration = await this._growthDeskRepository.getIntegration(
      orgId,
      id
    );
    if (!integration) {
      errors.push({
        index: null,
        message: `The growth desk's channel ${id} is not a channel of this organization`,
      });
      return undefined;
    }
    return integration.id;
  }

  // why a channel a request named is refused: only the desk's is accepted
  private notDeskChannel(requested: unknown) {
    const id = process.env.GROWTH_DESK_INTEGRATION_ID;
    return requested === undefined || !id || requested === id
      ? undefined
      : `integrationId ${String(
          requested
        )} is not the growth desk's channel, only ${id} is accepted`;
  }

  // Checks one research item against its kind's DTO: unknown fields, text
  // fields and sizes are refused. Returns the item to store with every
  // problem found, not only the first.
  private async checkResearchItem(
    raw: unknown,
    pushed = true
  ): Promise<{
    item?: ResearchPush;
    problems: string[];
  }> {
    if (!this.isObject(raw)) {
      return { problems: ['An item must be an object'] };
    }
    const problems: string[] = [];
    const fields = { ...raw };
    for (const key of RESEARCH_TEXT_FIELDS.filter((k) => k in fields)) {
      problems.push(
        `${key} is a text field: research holds pointers, never the text of a post or a draft`
      );
      delete fields[key];
    }
    const kind = fields.kind as ResearchKind;
    if (!RESEARCH_KINDS.includes(kind)) {
      problems.push(`kind must be one of ${RESEARCH_KINDS.join(', ')}`);
      return { problems };
    }

    const dto: new () => object = RESEARCH_ITEM_DTOS[kind];
    const instance = plainToInstance(dto, fields, {
      enableImplicitConversion: false,
    });
    const errors = await validate(instance as object, {
      whitelist: true,
      forbidNonWhitelisted: true,
      stopAtFirstError: true,
    });
    problems.push(...this.validationMessages(errors, kind));

    if (
      typeof fields.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(fields.date)
    ) {
      if (!this.isDate(fields.date)) {
        problems.push(`Invalid date ${fields.date}`);
      } else if (pushed && fields.date < this.today()) {
        problems.push(`The date ${fields.date} has passed`);
      }
    }
    if (this.isObject(fields.metrics)) {
      const entries = Object.entries(fields.metrics);
      if (entries.length > METRICS_MAX_KEYS) {
        problems.push(
          `metrics has ${entries.length} names, at most ${METRICS_MAX_KEYS}`
        );
      }
      for (const [name, value] of entries) {
        if (!METRIC_NAME.test(name)) {
          problems.push(`metrics.${name.slice(0, 40)} is not a metric name`);
        } else if (
          typeof value !== 'number' ||
          !Number.isInteger(value) ||
          value < 0
        ) {
          problems.push(
            `metrics.${name} must be a count (a whole number, 0 or more)`
          );
        }
      }
    }
    if (problems.length) {
      return { problems };
    }

    const { kind: _kind, date, integrationId, ...rest } = fields;
    const payload = JSON.stringify(rest);
    if (payload.length > RESEARCH_PAYLOAD_MAX) {
      return {
        problems: [
          `The item is over ${RESEARCH_PAYLOAD_MAX} characters as JSON`,
        ],
      };
    }
    return {
      problems,
      item: {
        kind,
        boardDate: date as string,
        sourcePostId: (kind === 'post'
          ? rest.sourcePostId
          : rest.targetPostId) as string,
        payload,
      },
    };
  }

  private validationMessages(
    errors: ValidationError[],
    kind: string
  ): string[] {
    return errors.flatMap((error) => [
      ...Object.entries(error.constraints || {}).map(([name, message]) =>
        name === 'whitelistValidation'
          ? `${error.property} is not a ${kind} field`
          : message
      ),
      ...this.validationMessages(error.children || [], kind),
    ]);
  }

  private async findResearch(orgId: string, id: string): Promise<ResearchRow> {
    const errors: DeskError[] = [];
    const integration = await this.deskIntegration(orgId, errors, []);
    this.refuse(errors);
    const item = await this._growthDeskRepository.getResearchItem(orgId, id);
    if (!item || item.integrationId !== integration) {
      throw new NotFoundException(`Research item ${id} was not found`);
    }
    return item;
  }

  // the item as every research route returns it: its fields at the top level
  private researchItem(row: ResearchRow) {
    return {
      id: row.id,
      kind: row.kind,
      date: row.boardDate,
      integrationId: row.integrationId,
      status: row.status,
      usedPostId: row.usedPostId,
      ...this.parse<Record<string, unknown>>(row.payload, {}),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private weeklyReview(row: WeeklyRow) {
    return {
      id: row.id,
      weekStart: row.weekStart,
      integrationId: row.integrationId,
      payload: this.parse<Record<string, unknown> | null>(row.payload, null),
      verifiedImpressions: row.verifiedImpressions,
      verifiedFollowers: row.verifiedFollowers,
      verifiedAsOf: row.verifiedAsOf,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  // a week starts on an ET Monday
  private checkWeekStart(weekStart: string, refuse: (message: string) => void) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || !this.isDate(weekStart)) {
      refuse(`Invalid weekStart ${weekStart}, expected YYYY-MM-DD`);
    } else if (dayjs.utc(weekStart).day() !== 1) {
      refuse(
        `weekStart ${weekStart} is a ${dayjs
          .utc(weekStart)
          .format('dddd')}, a week starts on a Monday`
      );
    }
  }

  // the request's problems as one 422, every one listed: each message names
  // the item (`items[1]: ...`), errors has them as objects
  private refuse(errors: DeskError[]) {
    if (!errors.length) {
      return;
    }
    errors.sort((a, b) => (a.index ?? -1) - (b.index ?? -1));
    throw new UnprocessableEntityException({
      statusCode: 422,
      error: 'Unprocessable Entity',
      message: errors.map(({ index, message }) =>
        index === null ? message : `items[${index}]: ${message}`
      ),
      errors,
    });
  }

  private toCursor(row: { boardDate: string; createdAt: Date; id: string }) {
    return Buffer.from(
      JSON.stringify([row.boardDate, row.createdAt.toISOString(), row.id])
    ).toString('base64url');
  }

  private fromCursor(cursor: string) {
    const value = this.parse<unknown>(
      Buffer.from(cursor, 'base64url').toString(),
      null
    );
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((part) => typeof part === 'string') &&
      dayjs(value[1]).isValid()
    ) {
      const [boardDate, createdAt, id] = value as string[];
      return { boardDate, createdAt: new Date(createdAt), id };
    }
    return undefined;
  }

  private today() {
    return dayjs().tz(DESK_TIMEZONE).format('YYYY-MM-DD');
  }

  private isDate(value: string) {
    return dayjs.utc(value, 'YYYY-MM-DD').format('YYYY-MM-DD') === value;
  }

  private isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private parse<T>(value: string | null, fallback: T): T {
    if (!value) {
      return fallback;
    }
    try {
      return JSON.parse(value);
    } catch (err) {
      return fallback;
    }
  }
}
