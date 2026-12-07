import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { TemporalService } from 'nestjs-temporal-core';
import { Webhook } from 'standardwebhooks';
import { IdeasRepository } from '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.repository';
import { sameWords } from '@gitroom/helpers/utils/strip.links';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import {
  CreateIdeaDto,
  CreateIdeaNoteDto,
  DeleteIdeaNotesDto,
  GetIdeasDto,
  IDEA_TEMPLATES,
  IdeaTemplate,
  MoveIdeaDto,
  PushIdeaNotesDto,
  PushIdeaVariationsDto,
  RequestIdeaNotesDto,
  RequestIdeaVariationsDto,
  UpdateIdeaDto,
  UpdateIdeaNoteDto,
} from '@gitroom/nestjs-libraries/dtos/ideas/ideas.dto';

// a request with no answer after this long can be sent again
export const IDEA_NO_ANSWER_MINUTES = 15;
// the title an idea gets from its first line
const TITLE_MAX = 300;

type IdeaRow = NonNullable<Awaited<ReturnType<IdeasRepository['getIdea']>>>;
type IdeaFields = Omit<IdeaRow, 'notes' | 'variations'>;

// The Ideas board (SMA-105). He writes ideas and asks for notes and
// variations in his session. Social, with the API key, reads ideas and
// answers the open request: it can't change an idea, and nothing here
// creates, queues or publishes a post.
@Injectable()
export class IdeasService {
  constructor(
    private _ideasRepository: IdeasRepository,
    private _growthDeskService: GrowthDeskService,
    private _temporalService: TemporalService
  ) {}

  async getIdeas(orgId: string, query: GetIdeasDto = {}) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    const ideas = await this._ideasRepository.getIdeas(
      orgId,
      channel,
      query.open
    );
    const posts = await this._ideasRepository.getPosts(
      orgId,
      ideas.flatMap((idea) => idea.variations.map((v) => v.usedPostId!))
    );
    return {
      ideas: ideas.map(({ _count, variations, ...idea }) => ({
        ...this.idea(idea),
        // the states of the posts made from it
        postStates: posts
          .filter((post) => variations.some((v) => v.usedPostId === post.id))
          .map((post) => post.state),
        noteCount: _count.notes,
        variationCount: _count.variations,
      })),
    };
  }

  async getIdea(orgId: string, id: string) {
    const { notes, variations, ...idea } = await this.find(orgId, id);
    const posts = await this.posts(
      orgId,
      variations.flatMap((v) => (v.usedPostId ? [v.usedPostId] : []))
    );
    return {
      ...this.idea(idea),
      notes,
      variations: variations.map((variation) => {
        const parts = this.list<string>(variation.parts);
        const post = posts.find((p) => p.id === variation.usedPostId);
        return {
          ...variation,
          parts,
          // what he made of it: his text now, and whether he changed it
          post: post
            ? { ...post, edited: !sameWords(parts, post.parts) }
            : null,
        };
      }),
    };
  }

  // the idea a desk post was started from, with its notes; null for any
  // other post, or once the idea is deleted
  async getIdeaOfPost(orgId: string, postId: string) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    const variation = await this.findVariation(orgId, channel, { postId });
    const idea =
      variation &&
      (await this._ideasRepository.getIdea(orgId, channel, variation.ideaId));
    return {
      idea: idea
        ? { id: idea.id, title: idea.title, body: idea.body, notes: idea.notes }
        : null,
    };
  }

  // the first line with text is the title, the rest is the body
  async createIdea(orgId: string, body: CreateIdeaDto) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    const [first, ...rest] = body.text.trim().split('\n');
    const line = first.trim();
    // a first line too long for a title stays whole in the body
    const long = line.length > TITLE_MAX;
    const status = body.status || 'unassigned';
    // on top of its column
    const [top] = await this._ideasRepository.getColumn(orgId, channel, status);
    const { id } = await this._ideasRepository.createIdea(orgId, channel, {
      title: long
        ? // not half an emoji
          `${line.slice(0, TITLE_MAX - 1).replace(/[\uD800-\uDBFF]$/, '')}…`
        : line,
      body: long ? body.text.trim() : rest.join('\n').trim(),
      status,
      position: top ? top.position - 1 : 0,
    });
    return this.getIdea(orgId, id);
  }

  async updateIdea(orgId: string, id: string, body: UpdateIdeaDto) {
    await this.update(orgId, id, {
      ...(body.title !== undefined ? { title: body.title.trim() } : {}),
      ...(body.body !== undefined ? { body: body.body } : {}),
      ...(body.labels !== undefined
        ? {
            labels: JSON.stringify([
              ...new Set(body.labels.map((label) => label.trim())),
            ]),
          }
        : {}),
      ...(body.media !== undefined
        ? {
            media: JSON.stringify(
              body.media.map(({ id, path, alt }) => ({ id, path, alt }))
            ),
          }
        : {}),
    });
    return this.getIdea(orgId, id);
  }

  // Puts an idea in a column, above beforeId or last. Only this idea is
  // written.
  async moveIdea(orgId: string, id: string, body: MoveIdeaDto) {
    await this.find(orgId, id);
    const column = (
      await this._ideasRepository.getColumn(
        orgId,
        await this._growthDeskService.deskChannel(orgId),
        body.status
      )
    ).filter((idea) => idea.id !== id);
    const at = body.beforeId
      ? column.findIndex((idea) => idea.id === body.beforeId)
      : column.length;
    if (at === -1) {
      throw new ConflictException('This column changed, reload the page');
    }
    const above = column[at - 1]?.position;
    const below = column[at]?.position;
    const position =
      above === undefined
        ? (below ?? 1) - 1
        : below === undefined
        ? above + 1
        : (above + below) / 2;
    await this.update(orgId, id, { status: body.status, position });
    return { id, status: body.status, position };
  }

  async deleteIdea(orgId: string, id: string) {
    await this.update(orgId, id, { deletedAt: new Date() });
    return { id, deleted: true };
  }

  // Undo on the board
  async restoreIdea(orgId: string, id: string) {
    await this.update(
      orgId,
      id,
      { deletedAt: null },
      { deletedAt: { not: null } }
    );
    return this.getIdea(orgId, id);
  }

  async createNote(orgId: string, id: string, body: CreateIdeaNoteDto) {
    await this.find(orgId, id);
    return this._ideasRepository.createNote(id, body.text.trim());
  }

  async updateNote(
    orgId: string,
    id: string,
    noteId: string,
    body: UpdateIdeaNoteDto
  ) {
    await this.find(orgId, id);
    if (!(await this._ideasRepository.updateNote(id, noteId, body.included))) {
      throw new NotFoundException(`Note ${noteId} was not found`);
    }
    return { id: noteId, included: body.included };
  }

  async deleteNote(orgId: string, id: string, noteId: string) {
    await this.find(orgId, id);
    if (!(await this._ideasRepository.deleteNote(id, noteId))) {
      throw new NotFoundException(`Note ${noteId} was not found`);
    }
    return { id: noteId, deleted: true };
  }

  // Every note of one run. The request itself isn't touched: it stays done, so
  // the same push again can't bring them back, and one still open goes on.
  async deleteNotes(orgId: string, id: string, query: DeleteIdeaNotesDto) {
    await this.find(orgId, id);
    const deleted = await this._ideasRepository.deleteNotes(
      id,
      query.requestId
    );
    if (!deleted) {
      throw new NotFoundException('These notes were already removed');
    }
    return { requestId: query.requestId, deleted };
  }

  // Gather notes: one run at a time. Its notes are added to the ones already
  // there.
  async requestNotes(orgId: string, id: string, body: RequestIdeaNotesDto) {
    const idea = await this.find(orgId, id);
    this.checkFree(idea.notesStatus, idea.notesRequestedAt, 'notes');
    const requestId = randomUUID();
    await this.update(
      orgId,
      id,
      {
        notesRequestId: requestId,
        notesStatus: 'open',
        notesGuidance: body.guidance?.trim() || null,
        notesMessage: null,
        notesRequestedAt: new Date(),
      },
      {
        deletedAt: null,
        notesRequestId: idea.notesRequestId,
        notesStatus: idea.notesStatus,
      }
    );
    await this.startWake(id, 'notes', requestId);
    return this.getIdea(orgId, id);
  }

  async cancelNotes(orgId: string, id: string) {
    await this.update(
      orgId,
      id,
      { notesStatus: 'cancelled' },
      { deletedAt: null, notesStatus: 'open' }
    );
    return this.getIdea(orgId, id);
  }

  async requestVariations(
    orgId: string,
    id: string,
    body: RequestIdeaVariationsDto
  ) {
    const idea = await this.find(orgId, id);
    this.checkFree(
      idea.variationsStatus,
      idea.variationsRequestedAt,
      'variations'
    );
    const requestId = randomUUID();
    await this.update(
      orgId,
      id,
      {
        variationsRequestId: requestId,
        variationsStatus: 'open',
        variationsTemplate: body.template,
        variationsDirection: body.direction?.trim() || null,
        variationsMessage: null,
        variationsRequestedAt: new Date(),
      },
      {
        deletedAt: null,
        variationsRequestId: idea.variationsRequestId,
        variationsStatus: idea.variationsStatus,
      }
    );
    await this.startWake(id, 'variations', requestId);
    return this.getIdea(orgId, id);
  }

  async cancelVariations(orgId: string, id: string) {
    await this.update(
      orgId,
      id,
      { variationsStatus: 'cancelled' },
      { deletedAt: null, variationsStatus: 'open' }
    );
    return this.getIdea(orgId, id);
  }

  // Social's answer to a Gather notes run. The same push again writes nothing
  // and returns the notes already stored; a run he cancelled or asked again
  // is a 422.
  async pushNotes(orgId: string, id: string, body: PushIdeaNotesDto) {
    const idea = await this.find(orgId, id);
    this.checkAnswer(
      body.requestId,
      idea.notesRequestId,
      idea.notesStatus,
      body.notes.length,
      body.message
    );
    const written = await this._ideasRepository.answerNotes(
      id,
      body.requestId,
      body.message?.trim() || null,
      body.notes.map((note, position) => ({
        author: 'bot',
        guidance: idea.notesGuidance,
        kind: note.kind,
        text: note.text.trim(),
        sourceLabel: note.sourceLabel,
        sourceUrl: note.sourceUrl,
        asOf: note.asOf,
        position,
      }))
    );
    const { notes, notesRequest } = await this.getIdea(orgId, id);
    this.checkStored(written, body.requestId, notesRequest);
    return {
      result: written ? 'created' : 'unchanged',
      notes: notes.filter((note) => note.requestId === body.requestId),
    };
  }

  // Social's answer to a variations request, in the shape its template asks
  // for
  async pushVariations(orgId: string, id: string, body: PushIdeaVariationsDto) {
    const idea = await this.find(orgId, id);
    this.checkAnswer(
      body.requestId,
      idea.variationsRequestId,
      idea.variationsStatus,
      body.variations.length,
      body.message
    );
    const template = idea.variationsTemplate as IdeaTemplate;
    const { output, count, parts } = IDEA_TEMPLATES[template];
    const problems = [
      ...(body.variations.length &&
      (body.variations.length < count[0] || body.variations.length > count[1])
        ? [
            `${template} takes ${count[0]} to ${count[1]} variations, not ${body.variations.length}`,
          ]
        : []),
      ...body.variations.flatMap((variation, index) => [
        ...(variation.parts.length < parts[0] ||
        variation.parts.length > parts[1]
          ? [
              `variations[${index}]: ${template} takes ${
                parts[0] === parts[1] ? parts[0] : parts.join(' to ')
              } parts, not ${variation.parts.length}`,
            ]
          : []),
        ...(variation.outline && template !== 'hook_article'
          ? [`variations[${index}]: outline is only for hook_article`]
          : []),
      ]),
    ];
    if (problems.length) {
      throw new UnprocessableEntityException(problems);
    }
    const written = await this._ideasRepository.answerVariations(
      id,
      body.requestId,
      body.message?.trim() || null,
      body.variations.map((variation, position) => ({
        template,
        output,
        angle: variation.angle,
        parts: JSON.stringify(variation.parts.map((part) => part.trim())),
        outline: variation.outline,
        caution: variation.caution,
        position,
      }))
    );
    const { variations, variationsRequest } = await this.getIdea(orgId, id);
    this.checkStored(written, body.requestId, variationsRequest);
    return {
      result: written ? 'created' : 'unchanged',
      variations: variations.filter(
        (variation) => variation.requestId === body.requestId
      ),
    };
  }

  // The edit rule (SMA-113): a post started from a variation goes to the
  // queue or out only once he changed its words.
  async checkEdited(
    orgId: string,
    integrationId: string,
    from: { id?: string; postId?: string },
    parts: string[]
  ) {
    const variation = await this.findVariation(orgId, integrationId, from);
    if (variation && sameWords(this.list<string>(variation.parts), parts)) {
      throw new UnprocessableEntityException(
        'These are still Grok Bot’s words. Change the text first, then schedule or publish it'
      );
    }
  }

  // A variation has one post at a time: a second one, started in another tab,
  // would take the link, and the first would lose the edit rule
  async checkNotStarted(
    orgId: string,
    integrationId: string,
    id: string,
    postId?: string
  ) {
    const variation = await this.findVariation(orgId, integrationId, { id });
    if (!variation?.usedPostId || variation.usedPostId === postId) {
      return;
    }
    const [post] = await this._ideasRepository.getPosts(orgId, [
      variation.usedPostId,
    ]);
    if (post?.state === 'DRAFT' || post?.state === 'QUEUE') {
      throw new ConflictException(
        'You already started a post from this variation, it is in your drafts or the queue'
      );
    }
  }

  // the same for a post already saved, with its stored text
  async checkPostEdited(orgId: string, integrationId: string, postId: string) {
    const [post] = await this.posts(orgId, [postId]);
    await this.checkEdited(orgId, integrationId, { postId }, post?.parts || []);
  }

  // The first save of a post started from a variation: they are linked, and
  // the idea is in progress. The post is saved by then, so a failure here is
  // logged and the next save tries again.
  async linkVariation(
    orgId: string,
    integrationId: string,
    id: string,
    postId: string
  ) {
    try {
      const variation = await this.findVariation(orgId, integrationId, { id });
      if (!variation || variation.usedPostId === postId) {
        return;
      }
      await this._ideasRepository.linkVariation(id, postId);
      await this.toColumn(
        orgId,
        integrationId,
        variation.ideaId,
        ['unassigned', 'todo'],
        'in_progress'
      );
    } catch (err) {
      console.error(
        `Variation ${id} not linked to post ${postId}: ${
          (err as Error)?.message
        }`
      );
    }
  }

  // A published post (the updatePost activity): its idea is done once every
  // post made from it is published. Never fails the publish.
  async postPublished(postId: string) {
    try {
      // a thread is out once its last part is
      const thread = await this._ideasRepository.getThreadOf(postId);
      if (!thread.every((part) => part.state === 'PUBLISHED')) {
        return;
      }
      const idea = await this._ideasRepository.getIdeaOfPosts(
        thread.map((part) => part.id)
      );
      if (idea?.status !== 'in_progress') {
        return;
      }
      const posts = await this._ideasRepository.getPosts(
        idea.organizationId,
        idea.variations.map((v) => v.usedPostId!)
      );
      if (posts.every((post) => post.state === 'PUBLISHED')) {
        await this.toColumn(
          idea.organizationId,
          idea.integrationId,
          idea.id,
          ['in_progress'],
          'done'
        );
      }
    } catch (err) {
      console.error(
        `Idea of published post ${postId} not moved: ${(err as Error)?.message}`
      );
    }
  }

  // One wake, called by the sendIdeaWake activity: a signed request with the
  // ids only, Social reads the idea with get_idea. Throws on a network error
  // or a non-2xx answer so the activity retries it, with the same eventId. A
  // request already answered, cancelled or replaced is skipped.
  async sendWake(
    ideaId: string,
    what: 'notes' | 'variations',
    requestId: string,
    lastAttempt: boolean
  ) {
    if (
      !this.wakeConfigured() ||
      !(await this._ideasRepository.getOpenRequest(ideaId, what, requestId))
    ) {
      return;
    }
    const type = `idea.${what}_requested`;
    const eventId = `${type}:${requestId}`;
    const status = await this.postWake(eventId, { type, ideaId, requestId });
    if (status === 'ok') {
      return;
    }
    if (lastAttempt) {
      // the line to alert on; never the URL, the key or the token
      console.error(
        `Idea wake FAILED idea=${ideaId} status=${status} eventId=${eventId}`
      );
    }
    throw new Error(`Idea wake ${eventId} failed: ${status}`);
  }

  private wakeConfigured() {
    return !!(
      process.env.SOCIAL_DESK_WEBHOOK_URL &&
      process.env.SOCIAL_DESK_WEBHOOK_SECRET
    );
  }

  // Never fails the button: without a wake, Social's morning check finds the
  // open request
  private async startWake(
    ideaId: string,
    what: 'notes' | 'variations',
    requestId: string
  ) {
    if (!this.wakeConfigured()) {
      return;
    }
    try {
      await this._temporalService.client
        .getRawClient()
        ?.workflow.start('ideaWakeWorkflow', {
          workflowId: `idea-wake_${requestId}`,
          taskQueue: 'main',
          args: [{ ideaId, what, requestId }],
        });
    } catch (err) {
      console.error(
        `Idea wake not started idea=${ideaId} request=${requestId}: ${
          (err as Error)?.message
        }`
      );
    }
  }

  // Signed with Standard Webhooks, as the stats wake (postReviewStats in
  // PostsService). 'ok', else the receiver's HTTP status, or an error code
  // when it never answered: the error's message can quote the URL.
  private async postWake(eventId: string, event: Record<string, string>) {
    const sentAt = new Date();
    const body = JSON.stringify({
      eventId,
      ...event,
      sentAt: sentAt.toISOString(),
    });
    try {
      const secret = process.env.SOCIAL_DESK_WEBHOOK_SECRET!;
      const signer = secret.startsWith('whsec_')
        ? new Webhook(secret)
        : new Webhook(Buffer.from(secret, 'utf8'), { format: 'raw' });
      const token = process.env.SOCIAL_DESK_WEBHOOK_TOKEN;
      // not the SSRF-safe fetch: this URL is set in env by hand and may be
      // on the tailnet
      const response = await fetch(process.env.SOCIAL_DESK_WEBHOOK_URL!, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'webhook-id': eventId,
          'webhook-timestamp': String(Math.floor(sentAt.getTime() / 1000)),
          'webhook-signature': signer.sign(eventId, sentAt, body),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
        signal: AbortSignal.timeout(30000),
      });
      return response.ok ? 'ok' : response.status;
    } catch (err) {
      const { name, cause } = err as Error & { cause?: { code?: string } };
      return cause?.code || name || 'Error';
    }
  }

  // on top of a column, when it is still in one of these
  private async toColumn(
    orgId: string,
    integrationId: string,
    id: string,
    from: string[],
    status: string
  ) {
    const [top] = await this._ideasRepository.getColumn(
      orgId,
      integrationId,
      status
    );
    await this._ideasRepository.updateIdea(
      orgId,
      integrationId,
      id,
      { status, position: top ? top.position - 1 : 0 },
      { deletedAt: null, status: { in: from } }
    );
  }

  private async findVariation(
    orgId: string,
    integrationId: string,
    from: { id?: string; postId?: string }
  ) {
    return from.id || from.postId
      ? this._ideasRepository.getVariation(orgId, integrationId, from)
      : null;
  }

  // posts with their thread as plain text, first post first
  private async posts(orgId: string, ids: string[]) {
    if (!ids.length) {
      return [];
    }
    const posts = await this._ideasRepository.getPosts(orgId, ids);
    const thread = await this._ideasRepository.getThreads(
      orgId,
      posts.map((post) => post.group)
    );
    return posts.map(({ group, ...post }) => {
      const parts: string[] = [];
      let part = thread.find((p) => p.id === post.id);
      while (part && parts.length < thread.length) {
        parts.push(
          stripHtmlValidation(
            'normal',
            part.content.replace(/<br\s*\/?>/gi, '\n'),
            false,
            true
          )
        );
        const id: string = part.id;
        part = thread.find((p) => p.parentPostId === id);
      }
      return { ...post, parts };
    });
  }

  private async find(orgId: string, id: string) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    const idea = await this._ideasRepository.getIdea(orgId, channel, id);
    if (!idea) {
      throw new NotFoundException(`Idea ${id} was not found`);
    }
    return idea;
  }

  // a conditional write; nothing matching is a 409 when the idea is there
  private async update(
    orgId: string,
    id: string,
    data: Parameters<IdeasRepository['updateIdea']>[3],
    where?: Parameters<IdeasRepository['updateIdea']>[4]
  ) {
    const channel = await this._growthDeskService.deskChannel(orgId);
    if (
      !(await this._ideasRepository.updateIdea(orgId, channel, id, data, where))
    ) {
      await this.find(orgId, id);
      throw new ConflictException('This idea changed, reload the page');
    }
  }

  private checkFree(
    status: string | null,
    requestedAt: Date | null,
    what: string
  ) {
    if (
      status === 'open' &&
      Date.now() - (requestedAt?.getTime() || 0) <
        IDEA_NO_ANSWER_MINUTES * 60000
    ) {
      throw new ConflictException(`Grok Bot is already working on ${what}`);
    }
  }

  private checkAnswer(
    requestId: string,
    current: string | null,
    status: string | null,
    count: number,
    message?: string
  ) {
    if (requestId !== current || status === 'cancelled') {
      throw new UnprocessableEntityException(
        `Request ${requestId} was cancelled or replaced, nothing was written`
      );
    }
    if (!count && !message?.trim()) {
      throw new UnprocessableEntityException(
        'An empty answer needs a message that says why'
      );
    }
  }

  // nothing written is fine for a repeated push, not for a run that was
  // cancelled or asked again in between
  private checkStored(
    written: boolean,
    requestId: string,
    request: { id: string; status: string | null } | null
  ) {
    if (!written && (request?.id !== requestId || request.status !== 'done')) {
      throw new UnprocessableEntityException(
        `Request ${requestId} was cancelled or replaced, nothing was written`
      );
    }
  }

  private idea(row: IdeaFields) {
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      status: row.status,
      position: row.position,
      labels: this.list<string>(row.labels),
      media: this.list<{ id: string; path: string; alt?: string }>(row.media),
      notesRequest: row.notesRequestId
        ? {
            id: row.notesRequestId,
            status: row.notesStatus,
            guidance: row.notesGuidance,
            message: row.notesMessage,
            requestedAt: row.notesRequestedAt,
          }
        : null,
      variationsRequest: row.variationsRequestId
        ? {
            id: row.variationsRequestId,
            status: row.variationsStatus,
            template: row.variationsTemplate,
            direction: row.variationsDirection,
            message: row.variationsMessage,
            requestedAt: row.variationsRequestedAt,
          }
        : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private list<T>(value: string): T[] {
    try {
      return JSON.parse(value);
    } catch (err) {
      return [];
    }
  }
}
