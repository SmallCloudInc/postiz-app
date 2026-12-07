import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import {
  COMPOSE_SLOTS,
  ComposeSlotsService,
} from '@gitroom/nestjs-libraries/database/prisma/compose-slots/compose-slots.service';
import { QUEUE_LOCK_MINUTES } from '@gitroom/nestjs-libraries/database/prisma/compose/compose.service';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { SourcePostsService } from '@gitroom/nestjs-libraries/database/prisma/source-posts/source-posts.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import {
  DecideDeskReplyDto,
  GetDeskRepliesDto,
  SendDeskReplyDto,
} from '@gitroom/nestjs-libraries/dtos/desk-replies/desk.replies.dto';
import {
  ResearchPostItemDto,
  ResearchReplyItemDto,
} from '@gitroom/nestjs-libraries/dtos/research/research.item.dto';

dayjs.extend(utc);
dayjs.extend(timezone);

// a thread older than this when the reply goes out gets a warning
const OLD_THREAD_HOURS = 6;
// a used item with no queued post is being sent, unless it has been so for
// this long (a send that died halfway)
const SENDING_MINUTES = 5;

type ResearchItem = Awaited<ReturnType<GrowthDeskService['getResearchItem']>>;
// a research item as a thread to answer: one of kind reply, or a post idea
// whose source post he answers from Research (SMA-103)
type ReplyItem = ResearchItem & ResearchReplyItemDto;

// The desk's Replies page (SMA-84): the threads Social pointed at for an ET
// day, answered in his own words, now or at the next slot's time. Nothing is
// written for a reply until he confirms it; then ReviewsService creates its
// draft and card and sends it with the review board's checks.
@Injectable()
export class DeskRepliesService {
  constructor(
    private _growthDeskService: GrowthDeskService,
    private _reviewsService: ReviewsService,
    private _composeSlotsService: ComposeSlotsService,
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager,
    private _sourcePostsService: SourcePostsService
  ) {}

  // An ET day's threads, each with when it was posted and his reply, if any.
  // The day's post ideas he answered from Research (SMA-103) come after them.
  async getReplies(orgId: string, query: GetDeskRepliesDto) {
    const date =
      query.date || dayjs().tz(COMPOSE_SLOTS.timezone).format('YYYY-MM-DD');
    const { items } = await this._growthDeskService.getResearch(orgId, {
      date,
      kind: 'reply',
    });
    const ideas = await this._growthDeskService.getResearch(orgId, {
      date,
      kind: 'post',
      status: 'used',
    });
    const all = [...items, ...ideas.items].map((item) =>
      this.toReplyItem(item)
    );
    const replies = await this._reviewsService.getDeskReplies(
      orgId,
      all.flatMap((item) => item.usedPostId || [])
    );
    const postedAt = await this.postedAt(orgId);

    return {
      date,
      items: all
        .map((item) => ({
          ...item,
          postedAt: postedAt(item),
          reply: replies.find((r) => r.postId === item.usedPostId) || null,
        }))
        // an idea that became a post of its own is not a reply
        .filter((item) => item.kind === 'reply' || item.reply),
    };
  }

  // the post a thread starts from, null when it can't be read
  async getPost(orgId: string, id: string) {
    const item = await this.replyItem(orgId, id);
    if (item.kind === 'post') {
      await this.checkSourcePost(orgId, item);
    }
    return {
      post: await this._sourcePostsService.getSourcePost(
        orgId,
        item.integrationId,
        item.targetPostId
      ),
    };
  }

  // Sends his reply now or schedules it, once: the item is claimed before
  // anything is written, so a second press is a 409. A refusal (the thread is
  // gone, X can't be reached) gives the item back. A dry run makes the same
  // checks and writes nothing.
  async send(orgId: string, id: string, body: SendDeskReplyDto) {
    const item = await this.replyItem(orgId, id);
    if (item.status !== 'new') {
      throw new ConflictException(
        `This thread is already ${item.status}, reload the page`
      );
    }
    if (item.kind === 'post') {
      await this.checkSourcePost(orgId, item);
    }
    const now = new Date();
    const next =
      body.mode === 'later'
        ? this._composeSlotsService.nextSlot(now)
        : undefined;
    if (
      next &&
      (body.slot || !body.dryRun) &&
      new Date(body.slot || 0).getTime() !== next.slot.getTime()
    ) {
      throw new UnprocessableEntityException(
        `The next slot is now ${this._composeSlotsService.describeSlot(
          next.slot
        )}, confirm it again`
      );
    }

    const reply = {
      integrationId: item.integrationId,
      text: body.text.trim(),
      targetPostId: item.targetPostId,
      targetUrl: item.threadUrl,
      authorHandle: item.authorHandle,
      authorFollowers: item.authorFollowers,
      whyReply: item.whyFits,
    };

    if (body.dryRun) {
      const { alreadyReplied } = await this._reviewsService.checkDeskReply(
        orgId,
        reply
      );
      const postedAt = (await this.postedAt(orgId))(item);
      const hours = postedAt
        ? dayjs(next?.slot || now).diff(postedAt, 'hour', true)
        : null;
      return {
        id,
        dryRun: true,
        mode: body.mode,
        text: reply.text,
        targetUrl: item.threadUrl,
        slot: next?.slot || null,
        alreadyReplied,
        // how old the thread is when the reply goes out, when that is old
        oldThreadHours:
          next && hours !== null && hours > OLD_THREAD_HOURS
            ? Math.floor(hours)
            : null,
      };
    }

    const publishDate =
      next &&
      this._composeSlotsService.resolveSlot(next.date, next.time, now)
        .publishDate;
    let claimed = await this._growthDeskService.moveReply(orgId, item, 'used');
    const sent = await this._reviewsService.sendDeskReply(orgId, reply, {
      publishDate,
      created: async (usedPostId) => {
        claimed = await this._growthDeskService.moveReply(
          orgId,
          claimed,
          'used',
          usedPostId
        );
      },
      removed: () => this._growthDeskService.moveReply(orgId, claimed, 'new'),
    });
    return {
      id,
      postId: sent.postId,
      mode: body.mode,
      slot: next?.slot || null,
      publishDate: publishDate || now,
    };
  }

  // Takes back a scheduled reply until QUEUE_LOCK_MINUTES before it goes out.
  // The thread is open again, and his text comes back for the box.
  async cancel(orgId: string, id: string) {
    const item = await this.replyItem(orgId, id);
    if (item.status !== 'used' || !item.usedPostId) {
      throw new ConflictException(
        'This thread has no scheduled reply, reload the page'
      );
    }
    const { text } = await this._reviewsService.cancelDeskReply(
      orgId,
      item.usedPostId,
      dayjs().add(QUEUE_LOCK_MINUTES, 'minute').toDate()
    );
    await this._growthDeskService.moveReply(orgId, item, 'new');
    return { id, text };
  }

  // Dismisses an open thread, or opens one again: a dismissed one, or one
  // whose reply failed. A thread whose reply is queued, published or being
  // sent stays as it is (409), so it can't be answered twice by mistake.
  async decide(orgId: string, id: string, body: DecideDeskReplyDto) {
    const item = await this.replyItem(orgId, id);
    const [reply] = item.usedPostId
      ? await this._reviewsService.getDeskReplies(orgId, [item.usedPostId])
      : [];
    if (item.kind === 'post' && !reply) {
      throw new BadRequestException(
        `Research item ${id} has no reply, change it on the Research page`
      );
    }
    const sending =
      (!reply || reply.state === 'DRAFT') &&
      dayjs(item.updatedAt).isAfter(
        dayjs().subtract(SENDING_MINUTES, 'minute')
      );
    const live = reply && ['QUEUE', 'PUBLISHED'].includes(reply.state);
    if (
      body.status === 'dismissed'
        ? item.status !== 'new'
        : item.status === 'used' && (live || sending)
    ) {
      throw new ConflictException(
        live
          ? 'This thread already has your reply, reload the page'
          : sending
          ? 'A reply to this thread is being sent, try again in a few minutes'
          : `This thread is already ${item.status}, reload the page`
      );
    }
    await this._growthDeskService.moveReply(orgId, item, body.status);
    return { id, status: body.status };
  }

  private async replyItem(orgId: string, id: string) {
    return this.toReplyItem(
      await this._growthDeskService.getResearchItem(orgId, id)
    );
  }

  // a post idea is answered at its source post, with its topic as the pointer
  private toReplyItem(item: ResearchItem): ReplyItem {
    if (item.kind === 'reply') {
      return item as ReplyItem;
    }
    const idea = item as ResearchItem & ResearchPostItemDto;
    return {
      ...idea,
      threadUrl: idea.sourceUrl,
      targetPostId: idea.sourcePostId,
      pointer: idea.topic,
    };
  }

  // A post idea can come from anywhere: its link must be a post of the
  // channel's platform, the one sourcePostId names, so a reply never goes to
  // another post than the one he sees.
  private async checkSourcePost(orgId: string, item: ReplyItem) {
    const provider = await this.provider(orgId);
    const linked = provider?.quoteSettings?.(item.threadUrl) || {};
    if (!Object.values(linked).includes(item.targetPostId)) {
      throw new UnprocessableEntityException(
        `The source of this idea is not a post on ${
          provider?.name || 'this channel'
        }, it can't be replied to`
      );
    }
  }

  // the provider of the desk's channel
  private async provider(orgId: string) {
    const integration = await this._integrationService.getIntegrationById(
      orgId,
      await this._growthDeskService.deskChannel(orgId)
    );
    return this._integrationManager.getSocialIntegration(
      integration?.providerIdentifier || ''
    );
  }

  // When a thread was posted: from its id when the channel's provider can
  // read it, else from the age Social pushed. Null when neither says.
  private async postedAt(orgId: string) {
    const provider = await this.provider(orgId);
    return (item: ReplyItem & { createdAt: Date }) =>
      provider?.postedAt?.(item.targetPostId) ||
      (item.ageMinutes === undefined
        ? null
        : dayjs(item.createdAt).subtract(item.ageMinutes, 'minute').toDate());
  }
}
