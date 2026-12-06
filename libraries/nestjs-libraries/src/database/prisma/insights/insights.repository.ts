import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class InsightsRepository {
  constructor(private _post: PrismaRepository<'post'>) {}

  // when the channel's posts went out, for the posting streak
  getPublishDates(orgId: string, integrationId: string) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        state: 'PUBLISHED',
        deletedAt: null,
        parentPostId: null,
        publishDate: { lte: new Date() },
      },
      orderBy: { publishDate: 'asc' },
      select: { publishDate: true },
    });
  }

  getGroups(orgId: string, postIds: string[]) {
    return this._post.model.post.findMany({
      where: { organizationId: orgId, id: { in: postIds } },
      select: { id: true, group: true },
    });
  }

  // how many posts each thread has on the channel (a group can also hold the
  // same post on other channels)
  countThreads(orgId: string, integrationId: string, groups: string[]) {
    return this._post.model.post.groupBy({
      by: ['group'],
      where: {
        organizationId: orgId,
        integrationId,
        group: { in: groups },
        deletedAt: null,
      },
      _count: { _all: true },
    });
  }
}
