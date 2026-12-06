import { PrismaRepository } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import { Injectable } from '@nestjs/common';
import { MediaLibraryQueryDto } from '@gitroom/nestjs-libraries/dtos/media/get.media.dto';
import { SaveMediaInformationDto } from '@gitroom/nestjs-libraries/dtos/media/save.media.information.dto';

@Injectable()
export class MediaRepository {
  constructor(private _media: PrismaRepository<'media'>) {}

  saveFile(org: string, fileName: string, filePath: string, originalName?: string) {
    return this._media.model.media.create({
      data: {
        organization: {
          connect: {
            id: org,
          },
        },
        name: fileName,
        path: filePath,
        originalName: originalName || null,
      },
      select: {
        id: true,
        name: true,
        originalName: true,
        path: true,
        thumbnail: true,
        alt: true,
        status: true,
      },
    });
  }

  startProcessing(org: string, id: string) {
    return this._media.model.media.update({
      where: { id, organizationId: org },
      data: { status: 'processing', processingError: null },
      select: { id: true, status: true },
    });
  }

  finishProcessing(
    org: string,
    id: string,
    data: { name?: string; path?: string; fileSize?: number; error?: string }
  ) {
    return this._media.model.media.update({
      where: { id, organizationId: org },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.path ? { path: data.path } : {}),
        ...(data.fileSize ? { fileSize: data.fileSize } : {}),
        status: data.error ? 'failed' : 'ready',
        processingError: data.error || null,
      },
      select: { id: true, status: true },
    });
  }

  getMediaStatus(org: string, id: string) {
    return this._media.model.media.findFirst({
      where: {
        id,
        organizationId: org,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        originalName: true,
        path: true,
        thumbnail: true,
        alt: true,
        status: true,
        processingError: true,
      },
    });
  }

  getMediaById(id: string) {
    return this._media.model.media.findUnique({
      where: {
        id,
      },
    });
  }

  deleteMedia(org: string, id: string) {
    return this._media.model.media.update({
      where: {
        id,
        organizationId: org,
      },
      data: {
        deletedAt: new Date(),
      },
    });
  }

  saveMediaInformation(org: string, data: SaveMediaInformationDto) {
    return this._media.model.media.update({
      where: {
        id: data.id,
        organizationId: org,
      },
      data: {
        alt: data.alt,
        thumbnail: data.thumbnail,
        thumbnailTimestamp: data.thumbnailTimestamp,
      },
      select: {
        id: true,
        name: true,
        originalName: true,
        alt: true,
        thumbnail: true,
        path: true,
        thumbnailTimestamp: true,
      },
    });
  }

  async getMedia(
    org: string,
    page: number,
    search?: string,
    filter?: Pick<MediaLibraryQueryDto, 'kind' | 'source'>
  ) {
    const pageNum = (page || 1) - 1;
    const trimmedSearch = search?.trim();
    // matches the name a library shows: the original name, or the stored
    // name for files that have none (added by agents or the AI generator)
    const nameContains = {
      contains: trimmedSearch,
      mode: 'insensitive' as const,
    };
    const searchFilter = trimmedSearch
      ? {
          OR: [
            { originalName: nameContains },
            { originalName: null, name: nameContains },
          ],
        }
      : {};
    const videoPath = { endsWith: '.mp4', mode: 'insensitive' as const };
    const kindFilter =
      filter?.kind === 'video'
        ? { path: videoPath }
        : filter?.kind === 'image'
        ? { NOT: { path: videoPath } }
        : {};
    const sourceFilter =
      filter?.source === 'generated'
        ? { originalName: null }
        : filter?.source === 'uploaded'
        ? { originalName: { not: null } }
        : {};
    const where = {
      organizationId: org,
      deletedAt: null as null,
      // still being normalized: it shows up once the workflow releases it
      status: { not: 'processing' },
      // search and source can both test originalName, so they are ANDed
      AND: [searchFilter, kindFilter, sourceFilter],
    };
    const total = await this._media.model.media.count({ where });
    const pages = Math.ceil(total / 18);
    const results = await this._media.model.media.findMany({
      where,
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        id: true,
        name: true,
        originalName: true,
        path: true,
        thumbnail: true,
        alt: true,
        thumbnailTimestamp: true,
        createdAt: true,
      },
      skip: pageNum * 18,
      take: 18,
    });

    return {
      pages,
      total,
      results,
    };
  }
}
