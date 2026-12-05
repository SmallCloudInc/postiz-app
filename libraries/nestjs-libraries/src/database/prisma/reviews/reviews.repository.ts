import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

const reviewSelect = {
  postId: true,
  status: true,
  variants: true,
  selectedVariant: true,
  originalText: true,
  approvedText: true,
  flags: true,
  rewriteNote: true,
  plannedSlot: true,
  latestStats: true,
  statsUpdatedAt: true,
  updatedAt: true,
  post: {
    select: {
      integrationId: true,
      state: true,
      publishDate: true,
      releaseURL: true,
    },
  },
};

@Injectable()
export class ReviewsRepository {
  constructor(
    private _postReview: PrismaRepository<'postReview'>,
    private _post: PrismaRepository<'post'>
  ) {}

  // the posts a plan-day request wants to re-plan, with their review status
  getPostsToPlan(orgId: string, ids: string[]) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        id: { in: ids },
      },
      select: {
        id: true,
        group: true,
        state: true,
        deletedAt: true,
        parentPostId: true,
        review: {
          select: {
            status: true,
          },
        },
      },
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
      orderBy: { plannedSlot: 'asc' },
      select: reviewSelect,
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
      },
    });
  }

  updateStats(
    orgId: string,
    postId: string,
    latestStats: string,
    statsHistory: string,
    statsUpdatedAt: Date
  ) {
    return this._postReview.model.postReview.update({
      where: { postId, organizationId: orgId },
      data: { latestStats, statsHistory, statsUpdatedAt },
      select: { postId: true },
    });
  }
}
