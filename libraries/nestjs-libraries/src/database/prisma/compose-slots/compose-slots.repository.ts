import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';

@Injectable()
export class ComposeSlotsRepository {
  constructor(private _post: PrismaRepository<'post'>) {}

  // The channel's posts publishing in [from, to), deleted ones and thread
  // replies (a post with a parent) left out. Reply cards and desk drafts are
  // in here too: the service tells them apart by their state and review card.
  getPostsInSlot(
    orgId: string,
    integrationId: string,
    from: Date,
    to: Date,
    // the post being moved, or the posts moved together
    ignorePostId?: string | string[]
  ) {
    return this._post.model.post.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        deletedAt: null,
        parentPostId: null,
        publishDate: { gte: from, lt: to },
        ...(ignorePostId?.length
          ? { id: { notIn: ([] as string[]).concat(ignorePostId) } }
          : {}),
      },
      orderBy: { publishDate: 'asc' },
      select: {
        id: true,
        publishDate: true,
        state: true,
        review: {
          select: {
            card: true,
          },
        },
      },
    });
  }
}
