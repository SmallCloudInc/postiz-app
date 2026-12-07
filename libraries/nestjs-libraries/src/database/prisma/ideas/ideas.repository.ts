import {
  PrismaRepository,
  PrismaTransaction,
} from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { Prisma, State } from '@prisma/client';

const ideaSelect = {
  id: true,
  title: true,
  body: true,
  status: true,
  position: true,
  labels: true,
  media: true,
  notesRequestId: true,
  notesStatus: true,
  notesGuidance: true,
  notesMessage: true,
  notesRequestedAt: true,
  variationsRequestId: true,
  variationsStatus: true,
  variationsTemplate: true,
  variationsDirection: true,
  variationsMessage: true,
  variationsRequestedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.IdeaSelect;

const noteSelect = {
  id: true,
  author: true,
  requestId: true,
  guidance: true,
  kind: true,
  text: true,
  sourceLabel: true,
  sourceUrl: true,
  asOf: true,
  included: true,
  createdAt: true,
} satisfies Prisma.IdeaNoteSelect;

const variationSelect = {
  id: true,
  requestId: true,
  template: true,
  output: true,
  angle: true,
  parts: true,
  outline: true,
  caution: true,
  position: true,
  suggestedSlot: true,
  usedPostId: true,
  createdAt: true,
} satisfies Prisma.IdeaVariationSelect;

@Injectable()
export class IdeasRepository {
  constructor(
    private _idea: PrismaRepository<'idea'>,
    private _ideaNote: PrismaRepository<'ideaNote'>,
    private _ideaVariation: PrismaRepository<'ideaVariation'>,
    private _post: PrismaRepository<'post'>,
    private _transaction: PrismaTransaction
  ) {}

  // the board: every idea, in column order, with its counts
  getIdeas(
    orgId: string,
    integrationId: string,
    open?: 'notes' | 'variations'
  ) {
    return this._idea.model.idea.findMany({
      where: {
        organizationId: orgId,
        integrationId,
        deletedAt: null,
        ...(open === 'notes' ? { notesStatus: 'open' } : {}),
        ...(open === 'variations' ? { variationsStatus: 'open' } : {}),
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      select: {
        ...ideaSelect,
        variations: {
          where: { usedPostId: { not: null } },
          select: { usedPostId: true },
        },
        _count: { select: { notes: true, variations: true } },
      },
    });
  }

  // one idea with its notes, newest run first, and its variations
  getIdea(orgId: string, integrationId: string, id: string) {
    return this._idea.model.idea.findFirst({
      where: { id, organizationId: orgId, integrationId, deletedAt: null },
      select: {
        ...ideaSelect,
        notes: {
          orderBy: [{ createdAt: 'desc' }, { position: 'asc' }],
          select: noteSelect,
        },
        variations: {
          orderBy: [{ createdAt: 'desc' }, { position: 'asc' }],
          select: variationSelect,
        },
      },
    });
  }

  // whether this request is still waiting for an answer
  getOpenRequest(id: string, what: 'notes' | 'variations', requestId: string) {
    return this._idea.model.idea.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(what === 'notes'
          ? { notesRequestId: requestId, notesStatus: 'open' }
          : { variationsRequestId: requestId, variationsStatus: 'open' }),
      },
      select: { id: true },
    });
  }

  // The variation a post was started from: the one named, else the one the
  // post is linked to. One of a deleted idea counts too.
  getVariation(
    orgId: string,
    integrationId: string,
    { id, postId }: { id?: string; postId?: string }
  ) {
    return this._ideaVariation.model.ideaVariation.findFirst({
      where: {
        ...(id ? { id } : { usedPostId: postId }),
        idea: { organizationId: orgId, integrationId },
      },
      select: { id: true, ideaId: true, parts: true, usedPostId: true },
    });
  }

  linkVariation(id: string, postId: string) {
    return this._ideaVariation.model.ideaVariation.update({
      where: { id },
      data: { usedPostId: postId },
      select: { id: true },
    });
  }

  // every part of the thread a post is in
  async getThreadOf(postId: string): Promise<{ id: string; state: State }[]> {
    const post = await this._post.model.post.findUnique({
      where: { id: postId },
      select: { group: true },
    });
    return post
      ? this._post.model.post.findMany({
          where: { group: post.group, deletedAt: null },
          select: { id: true, state: true },
        })
      : [];
  }

  // the idea a published post came from, with every post made from it
  getIdeaOfPosts(postIds: string[]) {
    return this._idea.model.idea.findFirst({
      where: {
        deletedAt: null,
        variations: { some: { usedPostId: { in: postIds } } },
      },
      select: {
        id: true,
        organizationId: true,
        integrationId: true,
        status: true,
        variations: {
          where: { usedPostId: { not: null } },
          select: { usedPostId: true },
        },
      },
    });
  }

  // the posts made from variations, as they are now; deleted ones are left out
  getPosts(orgId: string, ids: string[]) {
    return this._post.model.post.findMany({
      where: { organizationId: orgId, id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        group: true,
        state: true,
        publishDate: true,
        releaseURL: true,
      },
    });
  }

  getThreads(orgId: string, groups: string[]) {
    return this._post.model.post.findMany({
      where: { organizationId: orgId, group: { in: groups }, deletedAt: null },
      select: { id: true, parentPostId: true, content: true },
    });
  }

  // a column's ideas and their places, in order
  getColumn(orgId: string, integrationId: string, status: string) {
    return this._idea.model.idea.findMany({
      where: { organizationId: orgId, integrationId, deletedAt: null, status },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      select: { id: true, position: true },
    });
  }

  createIdea(
    orgId: string,
    integrationId: string,
    data: { title: string; body: string; status: string; position: number }
  ) {
    return this._idea.model.idea.create({
      data: { ...data, organizationId: orgId, integrationId },
      select: { id: true },
    });
  }

  // 0 when the idea isn't there (or, for a restore, isn't deleted)
  async updateIdea(
    orgId: string,
    integrationId: string,
    id: string,
    data: Prisma.IdeaUpdateManyMutationInput,
    where: Prisma.IdeaWhereInput = { deletedAt: null }
  ) {
    const { count } = await this._idea.model.idea.updateMany({
      where: { ...where, id, organizationId: orgId, integrationId },
      data,
    });
    return count;
  }

  createNote(ideaId: string, text: string) {
    return this._ideaNote.model.ideaNote.create({
      data: { ideaId, author: 'me', text },
      select: noteSelect,
    });
  }

  async updateNote(ideaId: string, id: string, included: boolean) {
    const { count } = await this._ideaNote.model.ideaNote.updateMany({
      where: { id, ideaId },
      data: { included },
    });
    return count;
  }

  async deleteNote(ideaId: string, id: string) {
    const { count } = await this._ideaNote.model.ideaNote.deleteMany({
      where: { id, ideaId },
    });
    return count;
  }

  // One run's notes. `in`, because it never matches his own notes (requestId
  // null), and a missing requestId fails instead of dropping the filter.
  async deleteNotes(ideaId: string, requestId: string) {
    const { count } = await this._ideaNote.model.ideaNote.deleteMany({
      where: { ideaId, requestId: { in: [requestId] } },
    });
    return count;
  }

  // Closes the run and stores its notes in one transaction. The run is closed
  // by a conditional write, so of two pushes at the same moment one writes.
  // False when the run isn't open any more.
  answerNotes(
    ideaId: string,
    requestId: string,
    message: string | null,
    notes: Omit<Prisma.IdeaNoteCreateManyInput, 'ideaId' | 'requestId'>[]
  ) {
    return this._transaction.model.$transaction(async (tx) => {
      const { count } = await tx.idea.updateMany({
        where: {
          id: ideaId,
          deletedAt: null,
          notesRequestId: requestId,
          notesStatus: 'open',
        },
        data: { notesStatus: 'done', notesMessage: message },
      });
      if (count) {
        await tx.ideaNote.createMany({
          data: notes.map((note) => ({ ...note, ideaId, requestId })),
        });
      }
      return !!count;
    });
  }

  // the same for variations
  answerVariations(
    ideaId: string,
    requestId: string,
    message: string | null,
    variations: Omit<
      Prisma.IdeaVariationCreateManyInput,
      'ideaId' | 'requestId'
    >[]
  ) {
    return this._transaction.model.$transaction(async (tx) => {
      const { count } = await tx.idea.updateMany({
        where: {
          id: ideaId,
          deletedAt: null,
          variationsRequestId: requestId,
          variationsStatus: 'open',
        },
        data: { variationsStatus: 'done', variationsMessage: message },
      });
      if (count) {
        await tx.ideaVariation.createMany({
          data: variations.map((variation) => ({
            ...variation,
            ideaId,
            requestId,
          })),
        });
      }
      return !!count;
    });
  }
}
