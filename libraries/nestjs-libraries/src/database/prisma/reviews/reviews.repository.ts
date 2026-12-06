import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';

const reviewSelect = {
  postId: true,
  status: true,
  variants: true,
  selectedVariant: true,
  originalText: true,
  approvedText: true,
  flags: true,
  rewriteNote: true,
  card: true,
  plannedSlot: true,
  latestStats: true,
  statsHistory: true,
  statsUpdatedAt: true,
  takingOff: true,
  updatedAt: true,
  post: {
    select: {
      integrationId: true,
      state: true,
      publishDate: true,
      releaseURL: true,
      releaseId: true,
      settings: true,
    },
  },
};

@Injectable()
export class ReviewsRepository {
  constructor(
    private _postReview: PrismaRepository<'postReview'>,
    private _post: PrismaRepository<'post'>,
    private _transaction: PrismaTransaction
  ) {}

  // the posts a plan-day request wants to re-plan or remove, with their
  // review status
  getPostsToPlan(orgId: string, ids: string[]) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        id: { in: ids },
      },
      select: {
        id: true,
        group: true,
        integrationId: true,
        state: true,
        deletedAt: true,
        parentPostId: true,
        childrenPost: {
          where: { deletedAt: null },
          select: { id: true },
          take: 1,
        },
        review: {
          select: {
            status: true,
            plannedSlot: true,
            card: true,
          },
        },
      },
    });
  }

  // the cards a plan-day request could collide with: those in its slots, and
  // every card of the day it replaces
  getCardsToPlanAround(
    orgId: string,
    slots: Date[],
    day?: { from: Date; to: Date }
  ) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { plannedSlot: { in: slots } },
          ...(day ? [{ plannedSlot: { gte: day.from, lt: day.to } }] : []),
        ],
        post: { deletedAt: null },
      },
      orderBy: { plannedSlot: 'asc' },
      select: {
        postId: true,
        status: true,
        plannedSlot: true,
        card: true,
        post: {
          select: {
            integrationId: true,
            state: true,
            parentPostId: true,
            childrenPost: {
              where: { deletedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
  }

  // Removes a planned card: its draft post is deleted (deletedAt, like
  // PostsRepository.deletePost) and the card goes with it, in one
  // transaction. Both writes are conditional on the checks the service made,
  // as in scheduleReview, so a card approved or a post scheduled in between
  // is left as it was.
  removePlanned(orgId: string, postId: string, statuses: string[]) {
    return this._transaction.model.$transaction(async (tx) => {
      const review = await tx.postReview.deleteMany({
        where: {
          organizationId: orgId,
          postId,
          status: { in: statuses },
        },
      });
      const post = await tx.post.updateMany({
        where: {
          organizationId: orgId,
          id: postId,
          state: 'DRAFT',
          deletedAt: null,
          parentPostId: null,
          childrenPost: { none: { deletedAt: null } },
        },
        data: { deletedAt: new Date() },
      });
      if (!review.count || !post.count) {
        throw new BadRequestException(
          `Post ${postId} changed while removing it, reload the board`
        );
      }
    });
  }

  upsertPlanned(
    orgId: string,
    postId: string,
    data: {
      variants: string;
      selectedVariant: string;
      originalText: string;
      plannedSlot: Date;
      card: string | null;
    }
  ) {
    // a re-plan starts the review again
    const values = {
      ...data,
      status: 'planned',
      approvedText: null as string | null,
      flags: null as string | null,
      rewriteNote: null as string | null,
    };

    return this._postReview.model.postReview.upsert({
      where: { postId },
      create: { ...values, postId, organizationId: orgId },
      update: values,
      select: {
        postId: true,
        status: true,
        selectedVariant: true,
        plannedSlot: true,
        card: true,
      },
    });
  }

  getReviewsBetween(orgId: string, from: Date, to: Date, status?: string) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        plannedSlot: { gte: from, lt: to },
        ...(status ? { status } : {}),
        post: { deletedAt: null },
      },
      // reply cards share their day's midnight, they come in planned order
      orderBy: [{ plannedSlot: 'asc' }, { createdAt: 'asc' }],
      select: reviewSelect,
    });
  }

  // the cards of the posts published since `from`, newest first, with what
  // the overdue stats banner shows
  getPublishedReviewsSince(orgId: string, from: Date) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        post: {
          deletedAt: null,
          state: 'PUBLISHED',
          publishDate: { gte: from },
        },
      },
      orderBy: { post: { publishDate: 'desc' } },
      select: {
        postId: true,
        card: true,
        variants: true,
        selectedVariant: true,
        originalText: true,
        approvedText: true,
        plannedSlot: true,
        statsUpdatedAt: true,
        post: {
          select: {
            state: true,
            publishDate: true,
            releaseURL: true,
            releaseId: true,
          },
        },
      },
    });
  }

  // A page of the cards planned in [from, to), in the same order as
  // getReviewsBetween, with postId last so the order is total. `after` is the
  // last card of the previous page: the page starts right after it, even if
  // it was deleted since.
  getReviewsPage(
    orgId: string,
    from: Date,
    to: Date,
    take: number,
    after?: { plannedSlot: Date; createdAt: Date; postId: string }
  ) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        plannedSlot: { gte: from, lt: to },
        post: { deletedAt: null },
        ...(after
          ? {
              OR: [
                { plannedSlot: { gt: after.plannedSlot } },
                {
                  plannedSlot: after.plannedSlot,
                  createdAt: { gt: after.createdAt },
                },
                {
                  plannedSlot: after.plannedSlot,
                  createdAt: after.createdAt,
                  postId: { gt: after.postId },
                },
              ],
            }
          : {}),
      },
      orderBy: [
        { plannedSlot: 'asc' },
        { createdAt: 'asc' },
        { postId: 'asc' },
      ],
      take,
      select: { ...reviewSelect, createdAt: true },
    });
  }

  getReviewsStats(orgId: string, postIds: string[]) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        postId: { in: postIds },
        post: { deletedAt: null },
      },
      select: {
        postId: true,
        statsHistory: true,
        takingOff: true,
        post: {
          select: {
            state: true,
            publishDate: true,
            releaseURL: true,
            releaseId: true,
          },
        },
      },
    });
  }

  // the posts ingest-stats can give a card: published, not deleted, a whole
  // post rather than a thread reply, and no card yet
  getPublishedPostsWithoutReview(orgId: string, ids: string[]) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        id: { in: ids },
        state: 'PUBLISHED',
        deletedAt: null,
        parentPostId: null,
        review: null,
      },
      select: {
        id: true,
        content: true,
        publishDate: true,
      },
    });
  }

  // A card for a published post that never had one, so its stats have
  // somewhere to go. Only the review row is written: the post's text, state
  // and date stay as they are. A card created in between is left as it is.
  createBackfilledReview(
    orgId: string,
    postId: string,
    data: {
      variants: string;
      originalText: string;
      plannedSlot: Date;
      card: string;
    }
  ) {
    return this._postReview.model.postReview.upsert({
      where: { postId },
      create: {
        ...data,
        postId,
        organizationId: orgId,
        status: 'scheduled',
      },
      update: {},
      select: { postId: true },
    });
  }

  // a post written in the desk, with its card when it has one
  getPostToCompose(orgId: string, postId: string) {
    return this._post.model.post.findFirst({
      where: { organizationId: orgId, id: postId },
      select: {
        content: true,
        state: true,
        deletedAt: true,
        parentPostId: true,
        review: { select: { card: true } },
      },
    });
  }

  // The card of a post written in the desk, written again on every save: his
  // text is the original text, so approvedText stays empty. Its stats,
  // flags and taking-off flag are left as they are. Only a card of the desk
  // (data.card) is updated, and one is created only when the post has none,
  // so a card planned on the board or backfilled in between is left as it
  // was and the save is refused.
  async upsertCompose(
    orgId: string,
    postId: string,
    data: {
      variants: string;
      originalText: string;
      status: string;
      plannedSlot: Date;
      card: string;
    }
  ) {
    const values = {
      ...data,
      selectedVariant: 'A',
      approvedText: null as string | null,
    };

    const updated = await this._postReview.model.postReview.updateMany({
      where: { organizationId: orgId, postId, card: data.card },
      data: values,
    });
    if (!updated.count) {
      const review = await this._postReview.model.postReview.upsert({
        where: { postId },
        create: { ...values, postId, organizationId: orgId },
        update: {},
        select: { card: true },
      });
      if (review.card !== data.card) {
        throw new BadRequestException(
          `Post ${postId} has a card on the review board, it wasn't written in the desk`
        );
      }
    }

    return this._postReview.model.postReview.findFirstOrThrow({
      where: { organizationId: orgId, postId },
      select: {
        postId: true,
        status: true,
        originalText: true,
        plannedSlot: true,
        card: true,
      },
    });
  }

  // the latest stats of the cards planned in a period, what the taking-off
  // rule compares a post with
  getStatsBaseline(orgId: string, from: Date, to: Date) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        plannedSlot: { gte: from, lt: to },
        latestStats: { not: null },
        post: { deletedAt: null },
      },
      select: {
        postId: true,
        plannedSlot: true,
        latestStats: true,
      },
    });
  }

  // the cards planned in a period that have ingested stats, for the winners
  // list
  getReviewsWithStats(orgId: string, from: Date, to: Date) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        plannedSlot: { gte: from, lt: to },
        latestStats: { not: null },
        post: { deletedAt: null },
      },
      orderBy: { plannedSlot: 'asc' },
      select: {
        postId: true,
        plannedSlot: true,
        variants: true,
        selectedVariant: true,
        approvedText: true,
        latestStats: true,
        statsUpdatedAt: true,
        takingOff: true,
        post: {
          select: {
            integrationId: true,
            state: true,
            publishDate: true,
            releaseURL: true,
            releaseId: true,
          },
        },
      },
    });
  }

  updateStats(
    orgId: string,
    postId: string,
    latestStats: string,
    statsHistory: string,
    statsUpdatedAt: Date,
    takingOff: boolean
  ) {
    return this._postReview.model.postReview.update({
      where: { postId, organizationId: orgId },
      data: { latestStats, statsHistory, statsUpdatedAt, takingOff },
      select: { postId: true },
    });
  }

  // what choosing a variant needs to check first
  getReviewForVariant(orgId: string, postId: string) {
    return this._postReview.model.postReview.findFirst({
      where: {
        organizationId: orgId,
        postId,
        post: { deletedAt: null },
      },
      select: {
        variants: true,
        status: true,
        card: true,
        post: {
          select: {
            state: true,
            parentPostId: true,
          },
        },
      },
    });
  }

  // Writes the variant to the review and its text to the draft post, in one
  // transaction. Both writes are conditional on the checks the service made,
  // so a post scheduled or a review approved in between is left alone and
  // nothing is written. The variant's text becomes the original text, so a
  // later edit is still told apart from it.
  selectVariant(
    orgId: string,
    postId: string,
    variant: string,
    content: string,
    statuses: string[]
  ) {
    return this._transaction.model.$transaction(async (tx) => {
      const review = await tx.postReview.updateMany({
        where: {
          organizationId: orgId,
          postId,
          status: { in: statuses },
        },
        data: { selectedVariant: variant, originalText: content },
      });
      const post = await tx.post.updateMany({
        where: {
          organizationId: orgId,
          id: postId,
          state: 'DRAFT',
          deletedAt: null,
          parentPostId: null,
        },
        data: { content },
      });
      if (!review.count || !post.count) {
        throw new BadRequestException(
          `Post ${postId} changed while choosing the variant, reload the board`
        );
      }
    });
  }

  // what recording an editor save needs: the card and its post as saved
  getReviewForEditor(orgId: string, postId: string) {
    return this._postReview.model.postReview.findFirst({
      where: {
        organizationId: orgId,
        postId,
        post: { deletedAt: null },
      },
      select: {
        status: true,
        originalText: true,
        approvedText: true,
        plannedSlot: true,
        card: true,
        post: {
          select: {
            state: true,
            content: true,
            publishDate: true,
          },
        },
      },
    });
  }

  // a day's cards with what approving the day needs to check first
  getReviewsToSchedule(orgId: string, from: Date, to: Date) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        plannedSlot: { gte: from, lt: to },
        post: { deletedAt: null },
      },
      orderBy: { plannedSlot: 'asc' },
      select: {
        postId: true,
        status: true,
        plannedSlot: true,
        card: true,
        post: {
          select: {
            state: true,
            content: true,
            publishDate: true,
            parentPostId: true,
            integration: {
              select: {
                providerIdentifier: true,
              },
            },
            childrenPost: {
              where: { deletedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
  }

  // a card's review status and post state as they are now
  getReviewState(orgId: string, postId: string) {
    return this._postReview.model.postReview.findFirstOrThrow({
      where: { organizationId: orgId, postId },
      select: {
        status: true,
        post: {
          select: {
            state: true,
            publishDate: true,
          },
        },
      },
    });
  }

  // Schedules a draft at its planned slot and marks its review scheduled, in
  // one transaction. Unlike PostsRepository.changeDate, which keeps a draft a
  // draft, the post goes straight from DRAFT to QUEUE (with the date and no
  // release, as changeDate's schedule action sets them), in a conditional
  // write like PostsRepository.publishNow. Both writes are conditional on the
  // checks the service made, as in selectVariant, so a post changed in
  // between is left as it was.
  scheduleReview(
    orgId: string,
    postId: string,
    publishDate: Date,
    statuses: string[]
  ) {
    return this._transaction.model.$transaction(async (tx) => {
      const review = await tx.postReview.updateMany({
        where: {
          organizationId: orgId,
          postId,
          status: { in: statuses },
        },
        data: { status: 'scheduled' },
      });
      const post = await tx.post.updateMany({
        where: {
          organizationId: orgId,
          id: postId,
          state: 'DRAFT',
          deletedAt: null,
          parentPostId: null,
          childrenPost: { none: { deletedAt: null } },
        },
        data: {
          state: 'QUEUE',
          publishDate,
          releaseId: null,
          releaseURL: null,
        },
      });
      if (!review.count || !post.count) {
        throw new BadRequestException(
          `Post ${postId} changed while scheduling, reload the board`
        );
      }
    });
  }

  // the original text is not touched, so the edit can still be compared
  // with it
  recordEditorSave(
    orgId: string,
    postId: string,
    data: { status: string; approvedText?: string; plannedSlot?: Date }
  ) {
    return this._postReview.model.postReview.update({
      where: { postId, organizationId: orgId },
      data,
      select: {
        postId: true,
        status: true,
        approvedText: true,
        plannedSlot: true,
      },
    });
  }

  // what moving the card to another slot needs to check first
  getReviewForSlot(orgId: string, postId: string) {
    return this._postReview.model.postReview.findFirst({
      where: {
        organizationId: orgId,
        postId,
        post: { deletedAt: null },
      },
      select: {
        status: true,
        plannedSlot: true,
        card: true,
        post: {
          select: {
            state: true,
            parentPostId: true,
            childrenPost: {
              where: { deletedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
  }

  // the status is left as it is, moving a card doesn't approve it
  updatePlannedSlot(orgId: string, postId: string, plannedSlot: Date) {
    return this._postReview.model.postReview.update({
      where: { postId, organizationId: orgId },
      data: { plannedSlot },
      select: { postId: true, status: true, plannedSlot: true },
    });
  }

  // Dismisses a reply card: the card leaves the board, its draft stays a
  // draft. Conditional on the checks the service made, as in selectVariant,
  // so a card or post changed in between is left as it was.
  async dismissReply(orgId: string, postId: string, statuses: string[]) {
    const review = await this._postReview.model.postReview.updateMany({
      where: {
        organizationId: orgId,
        postId,
        status: { in: statuses },
        post: { state: 'DRAFT', deletedAt: null },
      },
      data: { status: 'dismissed' },
    });
    if (!review.count) {
      throw new BadRequestException(
        `Post ${postId} changed while dismissing it, reload the board`
      );
    }
  }

  // what sending a reply card needs to check first
  getReplyToSend(orgId: string, postId: string) {
    return this._postReview.model.postReview.findFirst({
      where: {
        organizationId: orgId,
        postId,
        post: { deletedAt: null },
      },
      select: {
        status: true,
        originalText: true,
        approvedText: true,
        flags: true,
        plannedSlot: true,
        card: true,
        post: {
          select: {
            state: true,
            group: true,
            integrationId: true,
            parentPostId: true,
            childrenPost: {
              where: { deletedAt: null },
              select: { id: true },
              take: 1,
            },
            integration: {
              select: {
                providerIdentifier: true,
              },
            },
          },
        },
      },
    });
  }

  // the reply cards of these posts, for the desk's Replies page
  getReplies(orgId: string, postIds: string[]) {
    return this._postReview.model.postReview.findMany({
      where: {
        organizationId: orgId,
        postId: { in: postIds },
        post: { deletedAt: null },
      },
      select: {
        postId: true,
        originalText: true,
        approvedText: true,
        card: true,
        post: {
          select: {
            state: true,
            publishDate: true,
            releaseId: true,
            releaseURL: true,
          },
        },
      },
    });
  }

  // Takes back a scheduled reply: its post is deleted and its card goes with
  // it, as in removePlanned, only while it is queued to publish after
  // `after`. A post already being published is left as it was.
  cancelReply(orgId: string, postId: string, after: Date) {
    return this._transaction.model.$transaction(async (tx) => {
      const review = await tx.postReview.deleteMany({
        where: { organizationId: orgId, postId, status: 'scheduled' },
      });
      const post = await tx.post.updateMany({
        where: {
          organizationId: orgId,
          id: postId,
          state: 'QUEUE',
          deletedAt: null,
          publishDate: { gt: after },
        },
        data: { state: 'DRAFT', deletedAt: new Date() },
      });
      if (!review.count || !post.count) {
        throw new UnprocessableEntityException(
          `Post ${postId} is being sent or is not scheduled any more, it can't be cancelled`
        );
      }
    });
  }

  // Another reply card of the organization that answers the same post and
  // was sent (queued or published): he already replied in that thread. The
  // card column is the compact JSON ReviewsService.toReplyCard writes
  // (JSON.stringify), so the target is matched in it as written there; keep
  // the two in step.
  countSentRepliesTo(orgId: string, postId: string, targetPostId: string) {
    return this._postReview.model.postReview.count({
      where: {
        organizationId: orgId,
        postId: { not: postId },
        card: {
          contains: `"targetPostId":${JSON.stringify(targetPostId)}`,
        },
        post: {
          deletedAt: null,
          state: { in: ['QUEUE', 'PUBLISHED'] },
        },
      },
    });
  }

  // Sends a reply card: the draft goes from DRAFT to QUEUE at the current
  // time (or at publishDate, the desk's Later) with the reply settings merged into its settings, and the card is
  // marked scheduled, in one transaction. Like scheduleReview, both writes
  // are conditional on the checks the service made, so a card dismissed or a
  // post scheduled in between is left as it was, and a second press sends
  // nothing.
  sendReply(
    orgId: string,
    postId: string,
    data: {
      settings: Record<string, any>;
      flags?: string;
      publishDate?: Date;
    },
    statuses: string[]
  ) {
    return this._transaction.model.$transaction(async (tx) => {
      const current = await tx.post.findFirst({
        where: { organizationId: orgId, id: postId, deletedAt: null },
        select: { settings: true },
      });
      let settings: Record<string, any> = {};
      try {
        settings = JSON.parse(current?.settings || '{}');
      } catch (err) {}

      const review = await tx.postReview.updateMany({
        where: {
          organizationId: orgId,
          postId,
          status: { in: statuses },
        },
        data: {
          status: 'scheduled',
          ...(data.flags !== undefined ? { flags: data.flags } : {}),
        },
      });
      const post = await tx.post.updateMany({
        where: {
          organizationId: orgId,
          id: postId,
          state: 'DRAFT',
          deletedAt: null,
          parentPostId: null,
          childrenPost: { none: { deletedAt: null } },
        },
        data: {
          state: 'QUEUE',
          publishDate: data.publishDate || new Date(),
          settings: JSON.stringify({ ...settings, ...data.settings }),
          releaseId: null,
          releaseURL: null,
          error: null,
        },
      });
      if (!review.count || !post.count) {
        throw new BadRequestException(
          `Post ${postId} changed while sending it, reload the board`
        );
      }
    });
  }
}
