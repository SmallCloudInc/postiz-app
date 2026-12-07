import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { State } from '@prisma/client';
import dayjs from 'dayjs';
import { ComposeRepository } from '@gitroom/nestjs-libraries/database/prisma/compose/compose.repository';
import {
  COMPOSE_SLOTS,
  ComposeSlotsService,
} from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { IdeasService } from '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { CreatePostDto } from '@gitroom/nestjs-libraries/dtos/posts/create.post.dto';
import { ComposeDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.dto';
import { ComposeSlotDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.slot.dto';
import { ComposeReorderDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.reorder.dto';
import { GetComposeSlotsDto } from '@gitroom/nestjs-libraries/dtos/compose/get.compose.slots.dto';
import { plainTextToPostHtml } from '@gitroom/helpers/utils/sanitize.post.content';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';

// the mark of a post written in the desk in its card's JSON, as
// ReviewsService.saveComposeCard writes it ({"origin":"compose"})
const COMPOSE_CARD_MARK = '"origin":"compose"';

// A queued post due this soon is being published: it can't be moved,
// edited or unscheduled any more.
export const QUEUE_LOCK_MINUTES = 2;

// Publish in Write waits this long before the post is sent, for Undo. Undo
// stops a little earlier, so it never meets the send.
export const PUBLISH_HOLD_SECONDS = 10;
const UNDO_MARGIN_SECONDS = 1;

type DeskPost = NonNullable<Awaited<ReturnType<ComposeRepository['getPost']>>>;

// a desk post going to a slot, at the slot's freshly jittered time
interface Move {
  post: DeskPost;
  slot: Date;
  publishDate: Date;
}

const STATE_NAMES: Record<State, string> = {
  DRAFT: 'a draft',
  QUEUE: 'queued',
  PUBLISHED: 'published',
  ERROR: 'failed',
};
const STATE_LABELS: Record<State, string> = {
  DRAFT: 'draft',
  QUEUE: 'queued',
  PUBLISHED: 'published',
  ERROR: 'failed',
};

// The desk's Write and Queue (SMA-79): his posts on the desk's channel, saved
// as drafts, published now or queued in the posting slots of
// ComposeSlotsService. Every post gets its desk card (saveComposeCard). Every
// move re-rolls the slot's jitter and restarts the post's workflow through
// PostsService (changeDate, changePostStatus, publishNow), so the workflow
// sleeps until the new publishDate.
@Injectable()
export class ComposeService {
  constructor(
    private _composeRepository: ComposeRepository,
    private _composeSlotsService: ComposeSlotsService,
    private _postsService: PostsService,
    private _reviewsService: ReviewsService,
    private _growthDeskService: GrowthDeskService,
    private _integrationManager: IntegrationManager,
    private _ideasService: IdeasService
  ) {}

  // the desk's channel, or null when it isn't set up
  async getChannel(orgId: string) {
    return {
      integrationId: await this._growthDeskService.findDeskChannel(orgId),
    };
  }

  // the slots of today and the next days, each free or with the post in it
  async getSlots(orgId: string, query: GetComposeSlotsDto) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const slots = await this._composeSlotsService.slotsAhead(
      orgId,
      integrationId,
      query.days || 7
    );

    return {
      timezone: COMPOSE_SLOTS.timezone,
      integrationId,
      slots: slots.map(({ date, time, slot, post }) => ({
        date,
        time,
        slot,
        free: !post,
        postId: post?.id || null,
        state: post?.state || null,
      })),
    };
  }

  // his drafts, oldest publish date first
  async getDrafts(orgId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const posts = await this._composeRepository.getDeskPosts(
      orgId,
      integrationId,
      'DRAFT',
      COMPOSE_CARD_MARK
    );
    return { posts: await this.toViews(orgId, posts) };
  }

  // the queue: his queued posts still to publish, in slot order
  async getQueue(orgId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    return {
      posts: await this.toViews(
        orgId,
        await this.queue(orgId, integrationId, new Date())
      ),
    };
  }

  // What is going out, for Write's toast and the top of Queue: posts in
  // their hold (queued, undo while it is true), being sent, posted in the
  // last hour, and failed in the last 2 days.
  async getPublishing(orgId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const now = dayjs();
    const posts = await this._composeRepository.getPublishing(
      orgId,
      integrationId,
      COMPOSE_CARD_MARK,
      {
        due: now.add(PUBLISH_HOLD_SECONDS, 'second').toDate(),
        published: now.subtract(1, 'hour').toDate(),
        failed: now.subtract(2, 'day').toDate(),
      }
    );
    const views = await this.toViews(orgId, posts);
    return {
      posts: posts.map((post, index) => ({
        ...views[index],
        status:
          post.state === 'PUBLISHED'
            ? 'posted'
            : post.state === 'ERROR'
            ? 'failed'
            : now.isBefore(post.publishDate)
            ? 'queued'
            : 'sending',
        undo:
          post.state === 'QUEUE' &&
          now.add(UNDO_MARGIN_SECONDS, 'second').isBefore(post.publishDate),
        releaseURL: post.releaseURL || null,
        error:
          post.state === 'ERROR'
            ? this._postsService.publishError(post.error)
            : null,
      })),
    };
  }

  // Undo of Publish, while the post is in its hold: it is a draft again and
  // is not sent. A 409 once the send has started.
  async undoPublish(orgId: string, postId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    // a post already sent (or failed) gets cancelHold's 409 as well
    const post = await this.deskPost(orgId, postId, integrationId, [
      'QUEUE',
      'PUBLISHED',
      'ERROR',
    ]);
    await this._postsService.cancelHold(
      orgId,
      postId,
      UNDO_MARGIN_SECONDS
    );
    await this._reviewsService.saveComposeCard(
      orgId,
      postId,
      post.review!.plannedSlot
    );
    return this.view(orgId, postId);
  }

  // Saves a post written in the desk: a new one, or the one in postId. The
  // order is the one saveComposeCard needs: the post is saved, its card
  // written, then it is queued or published now, and the card written
  // again. A queued post saved in the slot it already has keeps its
  // publish time. mode draft on a queued post takes it out of the queue.
  //
  // Each save starts or stops the post's workflow once, and waits for it: a
  // new post or a draft is saved as a draft (createPost has no workflow to
  // stop, and doesn't wait), a queued post is saved with type update (no
  // workflow call, its running workflow keeps sleeping) and then
  // rescheduled, published now or unscheduled here.
  async compose(orgId: string, body: ComposeDto) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const now = new Date();
    const existing = body.postId
      ? await this.deskPost(orgId, body.postId, integrationId, [
          'DRAFT',
          'QUEUE',
        ])
      : undefined;
    if (existing?.state === 'QUEUE') {
      this.refuseLocked(existing, now);
    }
    if (body.variationId) {
      await this._ideasService.checkNotStarted(
        orgId,
        integrationId,
        body.variationId,
        body.postId
      );
    }
    // a variation's words can be saved, not queued or published
    if (body.mode !== 'draft') {
      await this._ideasService.checkEdited(
        orgId,
        integrationId,
        { id: body.variationId, postId: body.postId },
        body.parts.map((part) => part.text)
      );
    }

    const settings = await this.settings(orgId, integrationId, body, existing);
    const target = await this.target(orgId, integrationId, body, existing, now);
    const thread = existing ? await this.threadIds(orgId, existing) : [];

    const queued = existing?.state === 'QUEUE';
    const post = await this._postsService.mapTypeToPost(
      {
        type: queued ? 'update' : 'draft',
        shortLink: false,
        date: target.publishDate.toISOString(),
        tags: [],
        posts: [
          {
            integration: { id: integrationId },
            ...(existing?.group ? { group: existing.group } : {}),
            value: body.parts.map((part, index) => ({
              ...(thread[index] ? { id: thread[index] } : {}),
              content: plainTextToPostHtml(part.text),
              image: part.media || [],
            })),
            settings,
          },
        ],
      } as unknown as CreatePostDto,
      orgId
    );
    await this.validate(orgId, post, body.mode !== 'draft');

    // keepGroup: an update keeps its group, so open clients stay valid and
    // the thread parts he removed are swept by id
    const [created] = await this._postsService.createPost(
      orgId,
      post,
      'WEB',
      true
    );
    if (!created) {
      throw new BadRequestException('The post could not be saved');
    }
    const postId: string = created.postId;
    await this._reviewsService.saveComposeCard(
      orgId,
      postId,
      target.plannedSlot
    );
    if (body.variationId) {
      await this._ideasService.linkVariation(
        orgId,
        integrationId,
        body.variationId,
        postId
      );
    }

    if (body.mode === 'draft') {
      if (queued) {
        await this._postsService.changePostStatus(orgId, postId, 'draft');
        await this._reviewsService.saveComposeCard(
          orgId,
          postId,
          target.plannedSlot
        );
      }
      return this.view(orgId, postId);
    }

    if (body.mode === 'now') {
      await this._postsService.publishNow(
        orgId,
        postId,
        PUBLISH_HOLD_SECONDS
      );
    } else if (!queued) {
      await this._postsService.changePostStatus(orgId, postId, 'schedule');
    } else if (
      existing!.publishDate.getTime() !== target.publishDate.getTime()
    ) {
      // a queued post to another slot: its workflow restarts and sleeps
      // until the new publishDate
      await this._postsService.changeDate(
        orgId,
        postId,
        target.publishDate.toISOString(),
        'schedule'
      );
    }
    await this._reviewsService.saveComposeCard(
      orgId,
      postId,
      target.plannedSlot
    );

    return this.view(orgId, postId);
  }

  // Moves a draft or a queued post to an exact slot, the next free slot, or
  // the top of the queue. A draft moved to a slot is queued.
  async moveSlot(orgId: string, postId: string, body: ComposeSlotDto) {
    if (!!body.slot === !!body.position) {
      throw new BadRequestException(
        'Send either slot or position (next or top)'
      );
    }
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const now = new Date();
    const post = await this.deskPost(orgId, postId, integrationId, [
      'DRAFT',
      'QUEUE',
    ]);
    if (post.state === 'QUEUE') {
      this.refuseLocked(post, now);
    } else {
      await this._ideasService.checkPostEdited(orgId, integrationId, postId);
    }

    let moves: Move[];
    if (body.slot) {
      const slot = new Date(body.slot);
      moves = [{ post, ...this.resolve(slot, now) }];
    } else if (body.position === 'next') {
      const free = await this._composeSlotsService.nextFreeSlot(
        orgId,
        integrationId,
        { ignorePostId: postId, now }
      );
      moves = [{ post, ...this.resolve(free.slot, now) }];
    } else {
      moves = await this.toTop(orgId, integrationId, post, now);
    }

    await this.applyMoves(orgId, integrationId, moves);
    return this.view(orgId, postId);
  }

  // Reorders the first queued posts: they swap the slots they already hold.
  // postIds must be exactly the queue's first N posts, or the queue changed
  // since he read it and nothing moves (422).
  async reorder(orgId: string, body: ComposeReorderDto) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const now = new Date();
    const queue = await this.queue(orgId, integrationId, now);
    const ids = body.postIds;
    const first = queue.slice(0, ids.length);
    if (
      new Set(ids).size !== ids.length ||
      first.length !== ids.length ||
      !first.every((post) => ids.includes(post.id))
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message: `The queue changed: postIds must be the first ${ids.length} queued posts, reload the queue`,
        queue: queue.map((post) => post.id),
      });
    }

    const moves: Move[] = [];
    ids.forEach((id, index) => {
      if (first[index].id === id) {
        return;
      }
      const post = first.find((p) => p.id === id)!;
      this.refuseFixed(post, now);
      moves.push({
        post,
        ...this.resolve(first[index].review!.plannedSlot, now),
      });
    });

    await this.applyMoves(orgId, integrationId, moves);
    return this.getQueue(orgId);
  }

  // Takes a queued post out of the queue: it is a draft again (its workflow
  // stops) and its card is planned.
  async unschedule(orgId: string, postId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const post = await this.deskPost(orgId, postId, integrationId, ['QUEUE']);
    this.refuseLocked(post, new Date());

    await this._postsService.changePostStatus(orgId, postId, 'draft');
    await this._reviewsService.saveComposeCard(
      orgId,
      postId,
      post.review!.plannedSlot
    );
    return this.view(orgId, postId);
  }

  // Deletes a draft, its thread and its card. Drafts only: a queued post is
  // unscheduled first, and a published one is never deleted here.
  async deleteDraft(orgId: string, postId: string) {
    const integrationId = await this._growthDeskService.deskChannel(orgId);
    const post = await this.deskPost(orgId, postId, integrationId, ['DRAFT']);
    await this._postsService.deletePost(orgId, post.group);
    return { postId, deleted: true };
  }

  // Top: the post takes the earliest queued slot and the posts before it
  // move back one slot each. A draft (or a post not yet in the queue) pushes
  // the whole queue back, the last post going to the next free slot after
  // it. Posts due within QUEUE_LOCK_MINUTES or whose slot has started stay
  // where they are, the queue after them moves.
  private async toTop(
    orgId: string,
    integrationId: string,
    post: DeskPost,
    now: Date
  ): Promise<Move[]> {
    if (post.state === 'QUEUE') {
      this.refuseFixed(post, now);
    }
    const queue = (await this.queue(orgId, integrationId, now)).filter(
      (p) => !this.fixed(p, now)
    );
    const index = queue.findIndex((p) => p.id === post.id);
    if (index === 0) {
      return [];
    }
    const others = index > 0 ? queue.slice(0, index) : queue;
    if (!others.length) {
      const free = await this._composeSlotsService.nextFreeSlot(
        orgId,
        integrationId,
        { ignorePostId: post.id, now }
      );
      return [{ post, ...this.resolve(free.slot, now) }];
    }

    const slots = others.map((p) => p.review!.plannedSlot);
    if (index > 0) {
      slots.push(post.review!.plannedSlot);
    } else {
      const free = await this._composeSlotsService.nextFreeSlot(
        orgId,
        integrationId,
        {
          after: slots[slots.length - 1],
          ignorePostId: post.id,
          now,
        }
      );
      slots.push(free.slot);
    }

    return [post, ...others].map((p, i) => ({
      post: p,
      ...this.resolve(slots[i], now),
    }));
  }

  // Each move goes through PostsService: a queued post through changeDate
  // (schedule: the workflow restarts and sleeps until the new publishDate),
  // a draft through changeDate (update) then changePostStatus, which queues
  // it and starts its workflow. Its card follows. First, every slot the
  // posts move into must be free of any other post (one moved in the
  // calendar, say). The moves run one after the other, not in one
  // transaction; the last one, the only one into a new slot, goes first. A
  // failure halfway leaves the posts already moved where they went.
  private async applyMoves(
    orgId: string,
    integrationId: string,
    moves: Move[]
  ) {
    const moving = moves.map((move) => move.post.id);
    for (const move of moves) {
      await this._composeSlotsService.checkSlotFree(
        orgId,
        integrationId,
        move.slot,
        moving
      );
    }
    for (const move of [...moves].reverse()) {
      const { post, slot, publishDate } = move;
      if (post.state === 'DRAFT') {
        await this._postsService.changeDate(
          orgId,
          post.id,
          publishDate.toISOString(),
          'update'
        );
        await this._postsService.changePostStatus(orgId, post.id, 'schedule');
      } else {
        await this._postsService.changeDate(
          orgId,
          post.id,
          publishDate.toISOString(),
          'schedule'
        );
      }
      await this._reviewsService.saveComposeCard(orgId, post.id, slot);
    }
  }

  // Where a save puts the post: its publish date and its card's nominal
  // slot, and whether a queued post keeps the time it has.
  private async target(
    orgId: string,
    integrationId: string,
    body: ComposeDto,
    existing: DeskPost | undefined,
    now: Date
  ) {
    const keep = {
      publishDate: existing?.publishDate || now,
      plannedSlot: existing?.review?.plannedSlot || now,
    };

    switch (body.mode) {
      case 'draft':
        return keep;
      case 'now':
        return { publishDate: now, plannedSlot: now };
      case 'next': {
        // a queued post is already in its slot
        if (existing?.state === 'QUEUE') {
          return keep;
        }
        const free = await this._composeSlotsService.nextFreeSlot(
          orgId,
          integrationId,
          { ignorePostId: existing?.id, now }
        );
        const { slot, publishDate } = this.resolve(free.slot, now);
        return { publishDate, plannedSlot: slot };
      }
      case 'slot': {
        const slot = new Date(body.slot!);
        if (
          existing?.state === 'QUEUE' &&
          existing.review?.plannedSlot.getTime() === slot.getTime()
        ) {
          return keep;
        }
        const resolved = this.resolve(slot, now);
        await this._composeSlotsService.checkSlotFree(
          orgId,
          integrationId,
          slot,
          existing?.id
        );
        return {
          publishDate: resolved.publishDate,
          plannedSlot: resolved.slot,
        };
      }
      case 'at': {
        // a time he typed: that exact time, no jitter, and the card's
        // nominal slot is the same time
        const at = new Date(body.publishAt!);
        if (
          existing?.state === 'QUEUE' &&
          existing.publishDate.getTime() === at.getTime()
        ) {
          return keep;
        }
        if (at.getTime() <= now.getTime() + QUEUE_LOCK_MINUTES * 60 * 1000) {
          throw new UnprocessableEntityException(
            `${this._composeSlotsService.describeSlot(
              at
            )} is less than ${QUEUE_LOCK_MINUTES} minutes away, publish it now instead`
          );
        }
        return { publishDate: at, plannedSlot: at };
      }
    }
  }

  // The post's provider settings: the ones it has, his, then the quote, which
  // the channel's provider turns into its own settings (quoteSettings). No
  // quoteUrl removes a quote.
  private async settings(
    orgId: string,
    integrationId: string,
    body: ComposeDto,
    existing?: DeskPost
  ) {
    const integration = await this._composeRepository.getIntegration(
      orgId,
      integrationId
    );
    const provider = this._integrationManager.getSocialIntegration(
      integration?.providerIdentifier || ''
    );
    const quote = provider?.quoteSettings?.(body.quoteUrl || undefined);
    if (body.quoteUrl && !quote) {
      throw new UnprocessableEntityException(
        `quoteUrl ${body.quoteUrl} is not a post ${
          provider?.name || 'this channel'
        } can quote`
      );
    }

    const settings: Record<string, any> = {
      ...this.parse(existing?.settings),
      ...(body.settings || {}),
      ...(quote || {}),
    };
    delete settings.__type;
    return settings;
  }

  // The checks of the public API's create route: an empty post is refused
  // even as a draft; a post to queue or publish must also pass the channel's
  // settings, media and length rules.
  private async validate(orgId: string, body: CreatePostDto, publish: boolean) {
    const [validation] = await this._postsService.validatePosts(
      orgId,
      body.posts
    );
    const problem = validation.emptyContent
      ? 'Your post should have at least one character or one image.'
      : !publish
      ? undefined
      : !validation.valid
      ? validation.settingsError || 'Please fix your settings'
      : validation.errors !== true
      ? validation.errors
      : validation.tooLong
      ? `The maximum characters is ${validation.maximumCharacters}`
      : undefined;
    if (problem) {
      throw new BadRequestException(`${validation.name}: ${problem}`);
    }
  }

  // a slot as the time to publish at, with a new jitter; a time that isn't
  // a slot, or a slot that has started, is a 422
  private resolve(slot: Date, now: Date) {
    const { date, time } = this._composeSlotsService.slotOf(slot);
    const resolved = this._composeSlotsService.resolveSlot(date, time, now);
    if (resolved.slot.getTime() !== slot.getTime()) {
      throw new UnprocessableEntityException(
        `${slot.toISOString()} is not a slot, GET /compose/slots lists them`
      );
    }
    return { slot: resolved.slot, publishDate: resolved.publishDate };
  }

  // his queued posts still to publish, in slot order
  private queue(orgId: string, integrationId: string, now: Date) {
    return this._composeRepository.getDeskPosts(
      orgId,
      integrationId,
      'QUEUE',
      COMPOSE_CARD_MARK,
      now
    );
  }

  // a post written in the desk, on its channel, in one of these states
  private async deskPost(
    orgId: string,
    postId: string,
    integrationId: string,
    states: State[]
  ) {
    const post = await this._composeRepository.getPost(orgId, postId);
    if (!post || post.deletedAt) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    if (post.parentPostId) {
      throw new BadRequestException(
        `Post ${postId} is part of a thread, use its first post`
      );
    }
    if (!this.isCompose(post.review?.card)) {
      throw new BadRequestException(
        `Post ${postId} wasn't written in the desk`
      );
    }
    if (post.integrationId !== integrationId) {
      throw new BadRequestException(
        `Post ${postId} is not on the desk's channel`
      );
    }
    if (!states.includes(post.state)) {
      throw new BadRequestException(
        `Post ${postId} is ${STATE_NAMES[post.state]}, this works on ${states
          .map((state) => STATE_LABELS[state])
          .join(' or ')} posts only`
      );
    }
    return post;
  }

  // the card of a post written in the desk, see saveComposeCard
  private isCompose(card: string | null | undefined) {
    return this.parse(card).origin === 'compose';
  }

  // a queued post due within QUEUE_LOCK_MINUTES is being published
  private locked(post: DeskPost, now: Date) {
    return dayjs(post.publishDate).isBefore(
      dayjs(now).add(QUEUE_LOCK_MINUTES, 'minute')
    );
  }

  private refuseLocked(post: DeskPost, now: Date) {
    if (this.locked(post, now)) {
      throw new UnprocessableEntityException(
        `Post ${post.id} is due within ${QUEUE_LOCK_MINUTES} minutes, it can't be moved or changed`
      );
    }
  }

  // A post that stays where it is when the queue moves: locked, or its slot
  // has started, so the slot can't go to another post.
  private fixed(post: DeskPost, now: Date) {
    return (
      this.locked(post, now) ||
      post.review!.plannedSlot.getTime() <= now.getTime()
    );
  }

  private refuseFixed(post: DeskPost, now: Date) {
    this.refuseLocked(post, now);
    if (this.fixed(post, now)) {
      throw new UnprocessableEntityException(
        `The slot of post ${post.id} has started, it can't be moved`
      );
    }
  }

  // the ids of a post's thread, first post first
  private async threadIds(orgId: string, post: DeskPost) {
    const thread = await this._composeRepository.getThreads(orgId, [
      post.group,
    ]);
    return this.chain(thread, post.id).map((p) => p.id);
  }

  private chain<T extends { id: string; parentPostId: string | null }>(
    posts: T[],
    firstId: string
  ) {
    const parts: T[] = [];
    let current = posts.find((p) => p.id === firstId);
    while (current && parts.length <= posts.length) {
      parts.push(current);
      const id: string = current.id;
      current = posts.find((p) => p.parentPostId === id);
    }
    return parts;
  }

  private async view(orgId: string, postId: string) {
    const post = await this._composeRepository.getPost(orgId, postId);
    const [view] = await this.toViews(orgId, post ? [post] : []);
    return view;
  }

  // What the desk shows for a post: its thread as plain text with its media,
  // the slot it holds while queued, and whether it can still move.
  private async toViews(orgId: string, posts: DeskPost[]) {
    if (!posts.length) {
      return [];
    }
    const threads = await this._composeRepository.getThreads(
      orgId,
      posts.map((post) => post.group)
    );
    const now = new Date();

    return posts.map((post) => {
      const queued = post.state === 'QUEUE';
      const { __type, ...settings } = this.parse(post.settings);
      return {
        postId: post.id,
        group: post.group,
        state: post.state,
        cardStatus: post.review?.status || null,
        slot: queued ? post.review?.plannedSlot || null : null,
        slotET:
          queued && post.review
            ? this._composeSlotsService.describeSlot(post.review.plannedSlot)
            : null,
        publishDate: post.publishDate,
        locked: queued && this.locked(post, now),
        settings,
        parts: this.chain(
          threads.filter((p) => p.group === post.group),
          post.id
        ).map((part) => ({
          postId: part.id,
          text: stripHtmlValidation(
            'normal',
            part.content.replace(/<br\s*\/?>/gi, '\n'),
            false,
            true
          ),
          media: this.parse(part.image, []),
        })),
        updatedAt: post.updatedAt,
      };
    });
  }

  private parse<T = Record<string, any>>(
    value: string | null | undefined,
    fallback: T = {} as T
  ): T {
    if (!value) {
      return fallback;
    }
    try {
      return JSON.parse(value) ?? fallback;
    } catch (err) {
      return fallback;
    }
  }
}
