import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { State } from '@prisma/client';

const DESK_POST_SELECT = {
  id: true,
  group: true,
  state: true,
  publishDate: true,
  deletedAt: true,
  parentPostId: true,
  integrationId: true,
  settings: true,
  updatedAt: true,
  review: {
    select: {
      card: true,
      status: true,
      plannedSlot: true,
    },
  },
} as const;

@Injectable()
export class ComposeRepository {
  constructor(
    private _post: PrismaRepository<'post'>,
    private _integration: PrismaRepository<'integration'>
  ) {}

  // a post with what the compose routes check before they change it
  getPost(orgId: string, postId: string) {
    return this._post.model.post.findFirst({
      where: { organizationId: orgId, id: postId },
      select: DESK_POST_SELECT,
    });
  }

  // The desk's first posts on the channel in one state (their card's JSON
  // holds `cardMark`), in publish order; with `after`, only the ones
  // publishing after it.
  getDeskPosts(
    orgId: string,
    integrationId: string,
    state: State,
    cardMark: string,
    after?: Date
  ) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        deletedAt: null,
        parentPostId: null,
        state,
        review: { is: { card: { contains: cardMark } } },
        ...(after ? { publishDate: { gt: after } } : {}),
      },
      orderBy: { publishDate: 'asc' },
      select: DESK_POST_SELECT,
    });
  }

  // The desk's first posts on the channel going out or just gone out, newest
  // first: queued ones due by `due`, published ones since `published` and
  // failed ones since `failed`.
  getPublishing(
    orgId: string,
    integrationId: string,
    cardMark: string,
    { due, published, failed }: { due: Date; published: Date; failed: Date }
  ) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        deletedAt: null,
        parentPostId: null,
        review: { is: { card: { contains: cardMark } } },
        OR: [
          { state: 'QUEUE', publishDate: { gte: failed, lte: due } },
          { state: 'PUBLISHED', publishDate: { gte: published } },
          { state: 'ERROR', publishDate: { gte: failed } },
        ],
      },
      orderBy: { publishDate: 'desc' },
      select: { ...DESK_POST_SELECT, releaseURL: true, error: true },
    });
  }

  // the posts of these threads, for the parts of each desk post
  getThreads(orgId: string, groups: string[]) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        group: { in: groups },
        deletedAt: null,
      },
      select: {
        id: true,
        group: true,
        parentPostId: true,
        content: true,
        image: true,
      },
    });
  }

  // the provider of the desk's channel
  getIntegration(orgId: string, id: string) {
    return this._integration.model.integration.findFirst({
      where: { organizationId: orgId, id, deletedAt: null },
      select: { id: true, providerIdentifier: true },
    });
  }
}
