import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaRepository } from './media.repository';

// Prisma is replaced by a stub so the spec only checks the `where` the
// library list sends
vi.mock('@gitroom/nestjs-libraries/database/prisma/prisma.service', () => ({
  PrismaRepository: class {},
}));

describe('MediaRepository.getMedia', () => {
  let count: ReturnType<typeof vi.fn>;
  let findMany: ReturnType<typeof vi.fn>;
  let repository: MediaRepository;

  beforeEach(() => {
    count = vi.fn().mockResolvedValue(0);
    findMany = vi.fn().mockResolvedValue([]);
    repository = new MediaRepository({
      model: { media: { count, findMany } },
    } as unknown as ConstructorParameters<typeof MediaRepository>[0]);
  });

  const where = () => findMany.mock.calls[0][0].where;

  it('searches the shown name: the original name, or the stored name when there is none', async () => {
    await repository.getMedia('org', 1, '  hero ');
    const nameContains = { contains: 'hero', mode: 'insensitive' };
    expect(where().AND[0]).toEqual({
      OR: [
        { originalName: nameContains },
        { originalName: null, name: nameContains },
      ],
    });
    expect(count.mock.calls[0][0].where).toEqual(where());
  });

  it('adds no name condition without a search', async () => {
    await repository.getMedia('org', 1, '   ');
    expect(where().AND[0]).toEqual({});
  });

  it('still combines the search with the kind and source filters', async () => {
    await repository.getMedia('org', 1, 'hero', {
      kind: 'video',
      source: 'generated',
    });
    expect(where().AND).toEqual([
      expect.objectContaining({ OR: expect.any(Array) }),
      { path: { endsWith: '.mp4', mode: 'insensitive' } },
      { originalName: null },
    ]);
  });
});
