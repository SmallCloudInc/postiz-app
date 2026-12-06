import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Webhook } from 'standardwebhooks';
import { IdeasService } from './ideas.service';

vi.mock('@gitroom/nestjs-libraries/database/prisma/prisma.service', () => ({
  PrismaRepository: class {},
  PrismaTransaction: class {},
}));

// the service on a one-idea repository that keeps its conditional writes
const setup = () => {
  const row: any = {
    id: 'idea',
    title: 'T',
    body: '',
    status: 'todo',
    position: 0,
    labels: '[]',
    media: '[]',
    notesRequestId: null,
    notesStatus: null,
    notesGuidance: null,
    notesRequestedAt: null,
    variationsRequestId: null,
    variationsStatus: null,
    variationsTemplate: null,
    variationsRequestedAt: null,
    deletedAt: null,
    notes: [],
    variations: [],
  };
  const answer =
    (what: 'notes' | 'variations') =>
    async (_id: string, requestId: string, message: string, rows: object[]) => {
      if (
        row[`${what}RequestId`] !== requestId ||
        row[`${what}Status`] !== 'open'
      ) {
        return false;
      }
      row[`${what}Status`] = 'done';
      row[`${what}Message`] = message;
      row[what].unshift(...rows.map((r) => ({ ...r, requestId })));
      return true;
    };
  const repository = {
    getIdea: async (_o: string, _c: string, id: string) =>
      id === row.id && !row.deletedAt
        ? { ...row, notes: [...row.notes] }
        : null,
    getColumn: vi.fn(async () => [] as { id: string; position: number }[]),
    createIdea: vi.fn(async (_o: string, _c: string, data: object) => {
      Object.assign(row, data);
      return { id: row.id };
    }),
    updateIdea: async (
      _o: string,
      _c: string,
      _id: string,
      data: object,
      where: Record<string, any> = { deletedAt: null }
    ) => {
      const matches = Object.entries(where).every(([key, value]) =>
        value && typeof value === 'object'
          ? row[key] !== null
          : row[key] === value
      );
      if (matches) {
        Object.assign(row, data);
      }
      return matches ? 1 : 0;
    },
    getOpenRequest: async (_i: string, what: string, requestId: string) =>
      row[`${what}RequestId`] === requestId && row[`${what}Status`] === 'open'
        ? { id: row.id }
        : null,
    answerNotes: answer('notes'),
    answerVariations: answer('variations'),
  };
  const start = vi.fn(async () => undefined);
  const service = new IdeasService(
    repository as any,
    { deskChannel: async () => 'desk-x' } as any,
    { client: { getRawClient: () => ({ workflow: { start } }) } } as any
  );
  return { row, service, repository, start };
};

const note = (text: string) => ({ text, sourceLabel: 'GitHub' });

describe('IdeasService', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('takes the title from the first line', async () => {
    await t.service.createIdea('org', { text: '\n  One \nTwo\n\nThree\n' });
    expect(t.repository.createIdea).toHaveBeenCalledWith('org', 'desk-x', {
      title: 'One',
      body: 'Two\n\nThree',
      status: 'unassigned',
      position: 0,
    });
  });

  it('moves an idea by writing only its own place', async () => {
    t.repository.getColumn.mockResolvedValue([
      { id: 'a', position: 1 },
      { id: 'idea', position: 2 },
      { id: 'b', position: 3 },
    ]);
    const move = async (beforeId?: string) =>
      (await t.service.moveIdea('org', 'idea', { status: 'done', beforeId }))
        .position;
    expect(await move('a')).toBe(0);
    expect(await move('b')).toBe(2);
    expect(await move()).toBe(4);
    await expect(move('gone')).rejects.toThrow(ConflictException);
  });

  it('keeps a first line too long for a title in the body', async () => {
    const text = 'a'.repeat(298) + '😀'.repeat(50);
    await t.service.createIdea('org', { text, status: 'done' });
    expect(t.row.title).toBe(`${'a'.repeat(298)}…`);
    expect(t.row.body).toBe(text);
  });

  it('adds each run to the notes, titled with its guidance', async () => {
    let idea = await t.service.requestNotes('org', 'idea', {});
    await t.service.pushNotes('org', 'idea', {
      requestId: idea.notesRequest!.id,
      notes: [note('first')],
    });
    idea = await t.service.requestNotes('org', 'idea', {
      guidance: ' the 401 ',
    });
    await t.service.pushNotes('org', 'idea', {
      requestId: idea.notesRequest!.id,
      notes: [note('second')],
    });
    expect(t.row.notes.map((n: any) => [n.text, n.guidance])).toEqual([
      ['second', 'the 401'],
      ['first', null],
    ]);
  });

  it('runs one at a time, and again after 15 minutes with no answer', async () => {
    await t.service.requestNotes('org', 'idea', {});
    await expect(t.service.requestNotes('org', 'idea', {})).rejects.toThrow(
      ConflictException
    );
    t.row.notesRequestedAt = new Date(Date.now() - 16 * 60000);
    const old = t.row.notesRequestId;
    await t.service.requestNotes('org', 'idea', {});
    await expect(
      t.service.pushNotes('org', 'idea', { requestId: old, notes: [note('x')] })
    ).rejects.toThrow(UnprocessableEntityException);
  });

  it('writes a repeated push once', async () => {
    const { notesRequest } = await t.service.requestNotes('org', 'idea', {});
    const push = { requestId: notesRequest!.id, notes: [note('x')] };
    expect((await t.service.pushNotes('org', 'idea', push)).result).toBe(
      'created'
    );
    const again = await t.service.pushNotes('org', 'idea', push);
    expect(again.result).toBe('unchanged');
    expect(again.notes).toHaveLength(1);
    expect(t.row.notes).toHaveLength(1);
  });

  it('refuses an answer to a cancelled run, and an empty one with no reason', async () => {
    const { notesRequest } = await t.service.requestNotes('org', 'idea', {});
    const requestId = notesRequest!.id;
    await expect(
      t.service.pushNotes('org', 'idea', { requestId, notes: [] })
    ).rejects.toThrow('needs a message');
    await t.service.cancelNotes('org', 'idea');
    await expect(
      t.service.pushNotes('org', 'idea', { requestId, notes: [note('x')] })
    ).rejects.toThrow(UnprocessableEntityException);
    expect(t.row.notes).toEqual([]);
  });

  it('checks variations against their template', async () => {
    const { variationsRequest } = await t.service.requestVariations(
      'org',
      'idea',
      {
        template: 'thread',
      }
    );
    const requestId = variationsRequest!.id;
    await expect(
      t.service.pushVariations('org', 'idea', {
        requestId,
        variations: [{ angle: 'a', parts: ['one'], outline: 'o' }],
      })
    ).rejects.toMatchObject({
      response: {
        message: [
          'variations[0]: thread takes 3 to 6 parts, not 1',
          'variations[0]: outline is only for hook_article',
        ],
      },
    });
    const { result, variations } = await t.service.pushVariations(
      'org',
      'idea',
      {
        requestId,
        variations: [{ angle: 'a', parts: ['one', 'two', 'three'] }],
      }
    );
    expect(result).toBe('created');
    expect(variations[0]).toMatchObject({
      output: 'thread',
      parts: ['one', 'two', 'three'],
    });
  });

  it('deletes and restores', async () => {
    await t.service.deleteIdea('org', 'idea');
    await expect(t.service.getIdea('org', 'idea')).rejects.toThrow(
      NotFoundException
    );
    expect((await t.service.restoreIdea('org', 'idea')).id).toBe('idea');
  });

  describe('the wake', () => {
    beforeEach(() => {
      vi.stubEnv('SOCIAL_DESK_WEBHOOK_URL', 'http://social.test/hook');
      vi.stubEnv('SOCIAL_DESK_WEBHOOK_SECRET', 'raw-key');
      vi.stubEnv('SOCIAL_DESK_WEBHOOK_TOKEN', 'token-1');
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('is off without its env, and the button still works', async () => {
      vi.stubEnv('SOCIAL_DESK_WEBHOOK_URL', '');
      const idea = await t.service.requestNotes('org', 'idea', {});
      expect(idea.notesRequest!.status).toBe('open');
      expect(t.start).not.toHaveBeenCalled();
    });

    it('never fails the button when it cannot start', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      t.start.mockRejectedValue(new Error('no temporal'));
      const idea = await t.service.requestNotes('org', 'idea', {});
      expect(idea.notesRequest!.status).toBe('open');
    });

    it('sends only ids, signed, with the same eventId on a retry', async () => {
      const error = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const post = vi.fn(async (_url: string, _init: any) => ({
        ok: false,
        status: 401,
      }));
      vi.stubGlobal('fetch', post);
      const idea = await t.service.requestNotes('org', 'idea', {
        guidance: 'secret plan',
      });
      const requestId = idea.notesRequest!.id;
      await expect(
        t.service.sendWake('idea', 'notes', requestId, false)
      ).rejects.toThrow('401');
      expect(error).not.toHaveBeenCalled();
      await expect(
        t.service.sendWake('idea', 'notes', requestId, true)
      ).rejects.toThrow('401');
      const [first, second] = post.mock.calls.map(([, init]) => init);
      const eventId = `idea.notes_requested:${requestId}`;
      expect(first.headers['webhook-id']).toBe(eventId);
      expect(second.headers['webhook-id']).toBe(eventId);
      expect(first.headers.Authorization).toBe('Bearer token-1');
      expect(Object.keys(JSON.parse(first.body))).toEqual([
        'eventId',
        'type',
        'ideaId',
        'requestId',
        'sentAt',
      ]);
      new Webhook(Buffer.from('raw-key'), { format: 'raw' }).verify(
        first.body,
        first.headers
      );
      expect(error).toHaveBeenCalledWith(
        `Idea wake FAILED idea=idea status=401 eventId=${eventId}`
      );
    });

    it('skips a request that is no longer open', async () => {
      const post = vi.fn();
      vi.stubGlobal('fetch', post);
      const idea = await t.service.requestNotes('org', 'idea', {});
      await t.service.cancelNotes('org', 'idea');
      await t.service.sendWake('idea', 'notes', idea.notesRequest!.id, false);
      expect(post).not.toHaveBeenCalled();
    });
  });
});
