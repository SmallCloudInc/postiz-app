import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const researchSelect = {
  id: true,
  integrationId: true,
  kind: true,
  boardDate: true,
  sourcePostId: true,
  status: true,
  payload: true,
  usedPostId: true,
  createdAt: true,
  updatedAt: true,
};

const weeklySelect = {
  id: true,
  integrationId: true,
  weekStart: true,
  payload: true,
  verifiedImpressions: true,
  verifiedFollowers: true,
  verifiedAsOf: true,
  createdAt: true,
  updatedAt: true,
};

// a research item as the service pushes it, checked in full
export type ResearchPush = {
  kind: string;
  boardDate: string;
  sourcePostId: string;
  payload: string;
};

// what a push did with each item, in request order
export type ResearchPushResult =
  | { result: 'created' | 'updated' | 'unchanged'; id: string }
  | { result: 'skipped'; id: string; status: string };

// a day and kind that would hold more items than its cap
export type ResearchOverCap = {
  boardDate: string;
  kind: string;
  count: number;
  cap: number;
};

@Injectable()
export class GrowthDeskRepository {
  constructor(
    private _researchItem: PrismaRepository<'researchItem'>,
    private _weeklyReview: PrismaRepository<'weeklyReview'>,
    private _integration: PrismaRepository<'integration'>,
    private _post: PrismaRepository<'post'>,
    private _transaction: PrismaTransaction
  ) {}

  // the growth desk's channel, when it is the organization's and not deleted
  getIntegration(orgId: string, id: string) {
    return this._integration.model.integration.findFirst({
      where: { organizationId: orgId, id, deletedAt: null },
      select: { id: true },
    });
  }

  // a post a used research item became
  getPost(orgId: string, id: string) {
    return this._post.model.post.findFirst({
      where: { organizationId: orgId, id, deletedAt: null },
      select: { id: true, state: true, settings: true },
    });
  }

  // Creates the new items and updates the ones already pushed that are still
  // new, in one serializable transaction: the items of the request's days are
  // read, each day's count per kind is checked against its cap, then written.
  // Two pushes at the same moment can't both pass a cap: the second one fails
  // to serialize and is retried, and then reads the first one's rows. A used
  // or dismissed item is left alone (skipped). When a cap would be passed,
  // nothing is written and overCap lists the days.
  async pushResearch(
    orgId: string,
    integrationId: string,
    items: ResearchPush[],
    caps: Record<string, number>
  ): Promise<{ results: ResearchPushResult[]; overCap: ResearchOverCap[] }> {
    return this.retryOnConflict(() =>
      this._transaction.model.$transaction(
        async (tx) => {
          const days = [...new Set(items.map((item) => item.boardDate))];
          const existing = await tx.researchItem.findMany({
            where: { organizationId: orgId, boardDate: { in: days } },
            select: {
              id: true,
              kind: true,
              boardDate: true,
              sourcePostId: true,
              status: true,
              payload: true,
              integrationId: true,
            },
          });
          const match = (item: ResearchPush) =>
            existing.find(
              (row) =>
                row.kind === item.kind &&
                row.boardDate === item.boardDate &&
                row.sourcePostId === item.sourcePostId
            );

          const counts = new Map<string, ResearchOverCap>();
          const count = (boardDate: string, kind: string) => {
            const key = `${boardDate}|${kind}`;
            const entry = counts.get(key) || {
              boardDate,
              kind,
              count: 0,
              cap: caps[kind],
            };
            entry.count++;
            counts.set(key, entry);
          };
          existing.forEach((row) => count(row.boardDate, row.kind));
          items
            .filter((item) => !match(item))
            .forEach((item) => count(item.boardDate, item.kind));
          const overCap = [...counts.values()].filter(
            (entry) => entry.count > entry.cap
          );
          if (overCap.length) {
            return { results: [], overCap };
          }

          const results: ResearchPushResult[] = [];
          for (const item of items) {
            const row = match(item);
            if (!row) {
              const created = await tx.researchItem.create({
                data: {
                  organizationId: orgId,
                  integrationId,
                  ...item,
                },
                select: { id: true },
              });
              results.push({ result: 'created', id: created.id });
            } else if (row.status !== 'new') {
              results.push({
                result: 'skipped',
                id: row.id,
                status: row.status,
              });
            } else if (
              row.payload === item.payload &&
              row.integrationId === integrationId
            ) {
              results.push({ result: 'unchanged', id: row.id });
            } else {
              await tx.researchItem.update({
                where: { id: row.id },
                data: { payload: item.payload, integrationId },
                select: { id: true },
              });
              results.push({ result: 'updated', id: row.id });
            }
          }
          return { results, overCap: [] };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )
    );
  }

  getResearchItems(orgId: string, ids: string[]) {
    return this._researchItem.model.researchItem.findMany({
      where: { organizationId: orgId, id: { in: ids } },
      select: researchSelect,
    });
  }

  getResearchItem(orgId: string, id: string) {
    return this._researchItem.model.researchItem.findFirst({
      where: { organizationId: orgId, id },
      select: researchSelect,
    });
  }

  // a page of items, newest day first, then newest first in a day; the
  // cursor is the last item of the previous page
  getResearchPage(
    orgId: string,
    integrationId: string,
    filter: { boardDate?: string; kind?: string; status?: string },
    take: number,
    cursor?: { boardDate: string; createdAt: Date; id: string }
  ) {
    return this._researchItem.model.researchItem.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        ...(filter.boardDate ? { boardDate: filter.boardDate } : {}),
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.status ? { status: filter.status } : {}),
        ...(cursor
          ? {
              OR: [
                { boardDate: { lt: cursor.boardDate } },
                {
                  boardDate: cursor.boardDate,
                  createdAt: { lt: cursor.createdAt },
                },
                {
                  boardDate: cursor.boardDate,
                  createdAt: cursor.createdAt,
                  id: { lt: cursor.id },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ boardDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take,
      select: researchSelect,
    });
  }

  // a conditional write: only when the item is as the service read it, so a
  // decision made in between is never overwritten. 0 when it changed.
  async updateResearchItem(
    orgId: string,
    id: string,
    read: { status: string; updatedAt: Date },
    data: { status: string; payload: string; usedPostId: string | null }
  ) {
    const { count } = await this._researchItem.model.researchItem.updateMany({
      where: {
        organizationId: orgId,
        id,
        status: read.status,
        updatedAt: read.updatedAt,
      },
      data,
    });
    return count;
  }

  // only a new item is deleted; 0 when it is not (or not found)
  async deleteNewResearchItem(orgId: string, id: string) {
    const { count } = await this._researchItem.model.researchItem.deleteMany({
      where: { organizationId: orgId, id, status: 'new' },
    });
    return count;
  }

  getWeeklyReview(orgId: string, integrationId: string, weekStart: string) {
    return this._weeklyReview.model.weeklyReview.findUnique({
      where: {
        organizationId_integrationId_weekStart: {
          organizationId: orgId,
          integrationId,
          weekStart,
        },
      },
      select: weeklySelect,
    });
  }

  // the newest week Social pushed a review for
  getLatestReviewedWeek(orgId: string, integrationId: string) {
    return this._weeklyReview.model.weeklyReview.findFirst({
      where: { organizationId: orgId, integrationId, payload: { not: null } },
      orderBy: { weekStart: 'desc' },
      select: { weekStart: true },
    });
  }

  // the weeks he entered a verified figure for, oldest snapshot first; an
  // entry he removed (both figures cleared) isn't one
  getVerifiedSnapshots(orgId: string, integrationId: string) {
    return this._weeklyReview.model.weeklyReview.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        verifiedAsOf: { not: null },
        OR: [
          { verifiedImpressions: { not: null } },
          { verifiedFollowers: { not: null } },
        ],
      },
      orderBy: [{ verifiedAsOf: 'asc' }, { weekStart: 'asc' }],
      select: {
        weekStart: true,
        verifiedImpressions: true,
        verifiedFollowers: true,
        verifiedAsOf: true,
      },
    });
  }

  // Social's push: writes payload only, never the verified* fields
  putWeeklyPayload(
    orgId: string,
    integrationId: string,
    weekStart: string,
    payload: string
  ) {
    return this.retryOnConflict(() =>
      this._weeklyReview.model.weeklyReview.upsert({
        where: {
          organizationId_integrationId_weekStart: {
            organizationId: orgId,
            integrationId,
            weekStart,
          },
        },
        create: { organizationId: orgId, integrationId, weekStart, payload },
        update: { payload },
        select: weeklySelect,
      })
    );
  }

  // the Weekly page's verified box: writes the verified* fields only
  putWeeklyVerified(
    orgId: string,
    integrationId: string,
    weekStart: string,
    data: {
      verifiedImpressions?: number | null;
      verifiedFollowers?: number | null;
      verifiedAsOf: Date;
    }
  ) {
    return this.retryOnConflict(() =>
      this._weeklyReview.model.weeklyReview.upsert({
        where: {
          organizationId_integrationId_weekStart: {
            organizationId: orgId,
            integrationId,
            weekStart,
          },
        },
        create: { organizationId: orgId, integrationId, weekStart, ...data },
        update: data,
        select: weeklySelect,
      })
    );
  }

  // retries a write that lost a race: a serialization failure (P2034), or
  // an insert another request made first on the same unique key (P2002),
  // which the retry then reads and updates
  private async retryOnConflict<T>(write: () => Promise<T>, attempts = 5) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write();
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (attempt >= attempts || (code !== 'P2034' && code !== 'P2002')) {
          throw err;
        }
      }
    }
  }
}
