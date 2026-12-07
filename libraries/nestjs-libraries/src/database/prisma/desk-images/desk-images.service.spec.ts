import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeskImagesService } from './desk-images.service';

vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/media/media.service',
  () => ({
    MediaService: class {},
  })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/source-posts/source-posts.service',
  () => ({ SourcePostsService: class {} })
);
vi.mock(
  '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service',
  () => ({ GrowthDeskService: class {} })
);
vi.mock('@gitroom/nestjs-libraries/upload/upload.factory', () => ({
  UploadFactory: {
    createStorage: () => ({
      uploadSimple: async () => 'http://desk/uploads/made.png',
    }),
  },
}));
vi.mock('@gitroom/helpers/utils/timer', () => ({
  timer: async () => undefined,
}));

const image = (text = 'Generated with codex/gpt-image-2.') => ({
  content: [
    { type: 'text', text },
    { type: 'image', data: 'aGk=', mimeType: 'image/png' },
  ],
});

describe('DeskImagesService', () => {
  let saveFile: ReturnType<typeof vi.fn>;
  let service: DeskImagesService;
  // the tools/call requests, and what answers them
  let calls: { name: string; arguments: any; auth: string }[];
  let answer: (name: string, n: number) => object;

  beforeEach(() => {
    vi.stubEnv('MAGPIE_IMAGE_URL', 'http://magpie/mcp');
    vi.stubEnv('MAGPIE_IMAGE_KEY', 'placeholder');
    vi.stubEnv('MAGPIE_IMAGE_MODEL', '');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    calls = [];
    answer = () => image();
    vi.stubGlobal('fetch', async (_url: string, init: any) => {
      const { method, params } = JSON.parse(init.body);
      let result = {};
      if (method === 'tools/call') {
        calls.push({ ...params, auth: init.headers.Authorization });
        result = answer(params.name, calls.length);
      }
      return new Response(JSON.stringify({ result }), {
        headers: { 'Content-Type': 'application/json', 'mcp-session-id': 's' },
      });
    });
    let n = 0;
    saveFile = vi.fn(async () => ({ id: `m${++n}` }));
    service = new DeskImagesService(
      { saveFile } as any,
      {
        deskChannel: async () => 'x',
        findDeskChannel: async () => 'x',
      } as any,
      { getSourcePost: async (): Promise<null> => null } as any
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const finish = async (body: any) => {
    const { id } = await service.generate('org', body);
    return vi.waitFor(async () => {
      const run = await service.getRun('org', id);
      expect(run.done).toBe(true);
      return run;
    });
  };
  const context = [
    { kind: 'post', text: 'My post' },
    { kind: 'note', text: 'A fact' },
  ];

  it('saves three images with no original name, so they show as Generated', async () => {
    const run = await finish({ context });
    expect(run).toMatchObject({ total: 3, failed: 0 });
    expect(run.images).toHaveLength(3);
    expect(saveFile.mock.calls).toEqual(
      Array(3).fill(['org', 'made.png', 'http://desk/uploads/made.png'])
    );
    expect(calls[0]).toMatchObject({
      name: 'generate_image',
      arguments: { model: 'codex/gpt-image-2', n: 1 },
      auth: 'Bearer placeholder',
    });
  });

  it('adds the typed prompt to the context', async () => {
    await finish({ context, prompt: 'Watercolour' });
    for (const call of calls) {
      expect(call.arguments.prompt).toContain('My post');
      expect(call.arguments.prompt).toContain('A fact');
      expect(call.arguments.prompt).toContain('Watercolour');
    }
  });

  it('keeps the notes after a very long thread', async () => {
    await finish({
      context: [
        ...Array(5).fill({ kind: 'thread', text: 'x'.repeat(20000) }),
        context[1],
      ],
    });
    expect(calls[0].arguments.prompt).toContain('A fact');
  });

  it('sends every note of a few gathers', async () => {
    await finish({
      context: Array.from({ length: 24 }, (_, i) => ({
        kind: 'note' as const,
        text: `note-${i} ${'x'.repeat(400)}`,
      })),
    });
    expect(calls[0].arguments.prompt).toContain('note-23 ');
  });

  it('waits for an image that is not ready', async () => {
    answer = (name) =>
      name === 'generate_image'
        ? {
            content: [
              {
                type: 'text',
                text: 'Call generation_result with id "job_123"',
              },
            ],
          }
        : image();
    expect((await finish({ context })).images).toHaveLength(3);
    expect(
      calls.filter((c) => c.name === 'generation_result')[0].arguments
    ).toEqual({ id: 'job_123' });
  });

  it('keeps the others when one fails', async () => {
    answer = (_name, n) =>
      n === 2
        ? { isError: true, content: [{ type: 'text', text: 'no' }] }
        : image();
    const run = await finish({ context });
    expect(run.images).toHaveLength(2);
    expect(run.failed).toBe(1);
  });

  it('refuses an image from another model', async () => {
    answer = () => image('Generated with openai/dall-e-3.');
    expect(await finish({ context })).toMatchObject({ images: [], failed: 3 });
    expect(saveFile).not.toHaveBeenCalled();
  });

  it('ends a run whose images were lost', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const { id } = await service.generate('org', { context } as any);
    expect((await service.getRun('org', id)).done).toBe(false);
    vi.useFakeTimers({ now: Date.now() + 5 * 60000 });
    expect(await service.getRun('org', id)).toMatchObject({
      done: true,
      failed: 3,
    });
  });

  it("does not show another organization's run", async () => {
    const { id } = await service.generate('org', { context } as any);
    await expect(service.getRun('other', id)).rejects.toThrow('not found');
  });

  it('is off without a URL, or with a model that is not Codex or Grok', async () => {
    expect(await service.getConfig('org')).toEqual({ enabled: true });
    vi.stubEnv('MAGPIE_IMAGE_MODEL', 'openai/gpt-image-2');
    expect(await service.getConfig('org')).toEqual({ enabled: false });
    vi.stubEnv('MAGPIE_IMAGE_MODEL', 'grok/grok-imagine-image');
    vi.stubEnv('MAGPIE_IMAGE_URL', '');
    expect(await service.getConfig('org')).toEqual({ enabled: false });
    await expect(service.generate('org', { context } as any)).rejects.toThrow(
      'not set up'
    );
  });

  it('needs a context or a prompt', async () => {
    await expect(
      service.generate('org', { context: [], prompt: ' ' })
    ).rejects.toThrow('Write something first');
    expect((await finish({ context: [], prompt: 'A cat' })).failed).toBe(0);
  });
});
