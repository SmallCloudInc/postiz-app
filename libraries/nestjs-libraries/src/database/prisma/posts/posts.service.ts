import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { PostsRepository } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.repository';
import { CreatePostDto } from '@gitroom/nestjs-libraries/dtos/posts/create.post.dto';
import dayjs from 'dayjs';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import {
  Integration,
  Post,
  Media,
  From,
  CreationMethod,
  State,
} from '@prisma/client';
import { GetPostsDto } from '@gitroom/nestjs-libraries/dtos/posts/get.posts.dto';
import { GetPostsListDto } from '@gitroom/nestjs-libraries/dtos/posts/get.posts.list.dto';
import { groupBy, shuffle, uniqBy } from 'lodash';
import { v4 as uuidv4 } from 'uuid';
import { CreateGeneratedPostsDto } from '@gitroom/nestjs-libraries/dtos/generator/create.generated.posts.dto';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { MediaService } from '@gitroom/nestjs-libraries/database/prisma/media/media.service';
import { ShortLinkService } from '@gitroom/nestjs-libraries/short-linking/short.link.service';
import { CreateTagDto } from '@gitroom/nestjs-libraries/dtos/posts/create.tag.dto';
import {
  minifyPostsList,
  minifyPosts,
} from '@gitroom/helpers/utils/posts.list.minify';
import { getSsrfSafeAxios } from '@gitroom/nestjs-libraries/dtos/webhooks/ssrf.safe.dispatcher';
import sharp from 'sharp';
import { UploadFactory } from '@gitroom/nestjs-libraries/upload/upload.factory';
import { Readable } from 'stream';
import { resolve, sep } from 'path';
import { readFileSync } from 'fs';
import { localMediaFile } from '@gitroom/nestjs-libraries/upload/local.media.file';
import { OpenaiService } from '@gitroom/nestjs-libraries/openai/openai.service';
dayjs.extend(utc);
dayjs.extend(timezone);
import * as Sentry from '@sentry/nestjs';
import { TemporalService } from 'nestjs-temporal-core';
import {
  TypedSearchAttributes,
  WorkflowExecutionAlreadyStartedError,
} from '@temporalio/common';
import { Webhook } from 'standardwebhooks';
import {
  organizationId,
  postId as postIdSearchParam,
} from '@gitroom/nestjs-libraries/temporal/temporal.search.attribute';
import {
  AnalyticsData,
  REVIEW_REPLY_SETTING,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { timer } from '@gitroom/helpers/utils/timer';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { RefreshToken } from '@gitroom/nestjs-libraries/integrations/social.abstract';
import { RefreshIntegrationService } from '@gitroom/nestjs-libraries/integrations/refresh.integration.service';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { stripLinks } from '@gitroom/helpers/utils/strip.links';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { stripHtmlValidation } from '@gitroom/helpers/utils/strip.html.validation';
import { postContentPlainText } from '@gitroom/helpers/utils/sanitize.post.content';
import { CreatePublicCommentDto } from '@gitroom/nestjs-libraries/dtos/comments/add.comment.dto';
import { countLength } from '@gitroom/helpers/utils/count.length';

// The review stats wake (SmallCloud): reviewStatsWorkflow POSTs to Social's
// routine at 1h, 24h and 7d after a post with a review card publishes, so
// Social can read its public metrics and push them back with ingest-stats.
// The URL, key and optional bearer token are set in env by hand, never
// stored.
let reviewStatsUnsetLogged = false;
// logs that show a time to a human use Eastern time
const REVIEW_STATS_LOG_TIMEZONE = 'America/Toronto';
const HOUR = 3600000;
// how long after the post published each wake goes out, as in
// reviewStatsWorkflow
export const REVIEW_STATS_WINDOWS = [
  { window: '1h', after: HOUR },
  { window: '24h', after: 24 * HOUR },
  { window: '7d', after: 7 * 24 * HOUR },
];
// a window with no snapshot this long after it was due is overdue
const REVIEW_STATS_OVERDUE_AFTER = HOUR / 2;

type PostWithConditionals = Post & {
  integration?: Integration;
  childrenPost: Post[];
};

@Injectable()
export class PostsService {
  private storage = UploadFactory.createStorage();
  constructor(
    private _postRepository: PostsRepository,
    private _integrationManager: IntegrationManager,
    private _integrationService: IntegrationService,
    private _mediaService: MediaService,
    private _shortLinkService: ShortLinkService,
    private _openaiService: OpenaiService,
    private _temporalService: TemporalService,
    private _refreshIntegrationService: RefreshIntegrationService
  ) {}

  searchForMissingThreeHoursPosts() {
    return this._postRepository.searchForMissingThreeHoursPosts();
  }

  claimSend(id: string) {
    return this._postRepository.claimSend(id);
  }

  getPostState(id: string) {
    return this._postRepository.getPostState(id);
  }

  async updatePost(id: string, postId: string, releaseURL: string) {
    const post = await this._postRepository.updatePost(id, postId, releaseURL);
    await this.startReviewStats(id, new Date());
    return post;
  }

  async updateResolvedRelease(
    id: string,
    orgId: string,
    releaseId: string,
    releaseURL: string
  ) {
    const post = await this._postRepository.updateResolvedRelease(
      id,
      orgId,
      releaseId,
      releaseURL
    );
    await this.startReviewStats(id, new Date());
    return post;
  }

  async getMissingContent(
    orgId: string,
    postId: string,
    forceRefresh = false
  ): Promise<{ id: string; url: string }[]> {
    const post = await this._postRepository.getPostById(postId, orgId);
    if (!post || post.releaseId !== 'missing') {
      return [];
    }

    const integrationProvider = this._integrationManager.getSocialIntegration(
      post.integration.providerIdentifier
    );

    if (!integrationProvider.missing) {
      return [];
    }

    const getIntegration = post.integration!;

    if (
      dayjs(getIntegration?.tokenExpiration).isBefore(dayjs()) ||
      forceRefresh
    ) {
      const data = await this._refreshIntegrationService.refresh(
        getIntegration
      );
      if (!data) {
        return [];
      }

      const { accessToken } = data;

      if (accessToken) {
        getIntegration.token = accessToken;

        if (integrationProvider.refreshWait) {
          await timer(10000);
        }
      } else {
        await this._integrationService.disconnectChannel(orgId, getIntegration);
        return [];
      }
    }

    try {
      return await integrationProvider.missing(
        getIntegration.internalId,
        getIntegration.token
      );
    } catch (e) {
      console.log(e);
      if (e instanceof RefreshToken) {
        return this.getMissingContent(orgId, postId, true);
      }
    }

    return [];
  }

  async getPostById(postId: string, orgId: string) {
    return this._postRepository.getPostById(postId, orgId);
  }

  async getPostTimeline(postId: string, orgId: string) {
    return this._postRepository.getPostTimeline(postId, orgId);
  }

  async updateReleaseId(orgId: string, postId: string, releaseId: string) {
    const post = await this._postRepository.getPostById(postId, orgId);

    // the URL is a bonus: connecting must not fail when it cannot be fetched
    let releaseURL: string | undefined;
    if (post?.releaseId === 'missing') {
      try {
        releaseURL = await this._integrationManager
          .getSocialIntegration(post.integration.providerIdentifier)
          .releaseUrl?.(
            post.integration.token,
            String(releaseId),
            post.integration
          );
      } catch (e) {
        console.log(e);
      }
    }

    const updated = await this._postRepository.updateReleaseId(
      postId,
      orgId,
      releaseId,
      releaseURL
    );
    // published when the post was marked PUBLISHED, before this id came in
    await this.startReviewStats(postId, post?.updatedAt || new Date());
    return updated;
  }

  async resolveRelease(
    orgId: string,
    post: {
      id: string;
      releaseId: string;
      releaseURL: string;
      settings: string;
      updatedAt?: Date;
      integration: Integration;
    }
  ) {
    const integrationProvider = this._integrationManager.getSocialIntegration(
      post.integration.providerIdentifier
    );

    const resolved = await integrationProvider.resolveReleaseId?.(
      post.integration.token,
      post.releaseId,
      post.integration,
      JSON.parse(post.settings || '{}'),
      post.releaseURL
    );
    if (
      !resolved ||
      !('postId' in resolved) ||
      resolved.postId === post.releaseId
    ) {
      return {
        releaseId: post.releaseId,
        releaseURL: post.releaseURL,
        pending: !!resolved && 'pending' in resolved,
        unavailable: !!resolved && 'unavailable' in resolved,
      };
    }

    await this._postRepository.updateResolvedRelease(
      post.id,
      orgId,
      resolved.postId,
      resolved.releaseURL
    );
    // published when the post was marked PUBLISHED, before it was resolved
    await this.startReviewStats(post.id, post.updatedAt || new Date());
    return {
      releaseId: resolved.postId,
      releaseURL: resolved.releaseURL,
      pending: false,
      unavailable: false,
    };
  }

  async getReleaseURL(
    orgId: string,
    postId: string,
    forceRefresh = false
  ): Promise<{
    releaseURL: string;
    pending?: boolean;
    unavailable?: boolean;
    reconnect?: boolean;
  }> {
    const post = await this._postRepository.getPostById(postId, orgId);
    if (!post || !post.releaseURL) {
      return { releaseURL: '' };
    }

    const integrationProvider = this._integrationManager.getSocialIntegration(
      post.integration.providerIdentifier
    );

    if (!integrationProvider.resolveReleaseId) {
      return { releaseURL: post.releaseURL };
    }

    const getIntegration = post.integration!;

    // only refreshed once the platform rejects the token, so a post that is
    // already resolved never reaches the platform
    if (forceRefresh) {
      const data = await this._refreshIntegrationService.refresh(
        getIntegration
      );
      if (!data) {
        return { releaseURL: post.releaseURL, reconnect: true };
      }

      const { accessToken } = data;

      if (accessToken) {
        getIntegration.token = accessToken;

        if (integrationProvider.refreshWait) {
          await timer(10000);
        }
      } else {
        await this._integrationService.disconnectChannel(orgId, getIntegration);
        return { releaseURL: post.releaseURL, reconnect: true };
      }
    }

    try {
      const { releaseURL, pending, unavailable } = await this.resolveRelease(
        orgId,
        post
      );
      return { releaseURL, pending, unavailable };
    } catch (e) {
      console.log(e);
      if (e instanceof RefreshToken && !forceRefresh) {
        return this.getReleaseURL(orgId, postId, true);
      }
    }

    return { releaseURL: post.releaseURL, pending: true };
  }

  async checkPostAnalytics(
    orgId: string,
    postId: string,
    date: number,
    forceRefresh = false
  ): Promise<AnalyticsData[] | { missing: true }> {
    const post = await this._postRepository.getPostById(postId, orgId);
    if (!post || !post.releaseId) {
      return [];
    }

    if (post.releaseId === 'missing') {
      return { missing: true };
    }

    const integrationProvider = this._integrationManager.getSocialIntegration(
      post.integration.providerIdentifier
    );

    if (!integrationProvider.postAnalytics) {
      return [];
    }

    const getIntegration = post.integration!;

    if (
      dayjs(getIntegration?.tokenExpiration).isBefore(dayjs()) ||
      forceRefresh
    ) {
      const data = await this._refreshIntegrationService.refresh(
        getIntegration
      );
      if (!data) {
        return [];
      }

      const { accessToken } = data;

      if (accessToken) {
        getIntegration.token = accessToken;

        if (integrationProvider.refreshWait) {
          await timer(10000);
        }
      } else {
        await this._integrationService.disconnectChannel(orgId, getIntegration);
        return [];
      }
    }

    // const getIntegrationData = await ioRedis.get(
    //   `integration:${orgId}:${post.id}:${date}`
    // );
    // if (getIntegrationData) {
    //   return JSON.parse(getIntegrationData);
    // }

    try {
      const { releaseId } = await this.resolveRelease(orgId, post);

      const loadAnalytics = await integrationProvider.postAnalytics(
        getIntegration.internalId,
        getIntegration.token,
        releaseId,
        date
      );
      await ioRedis.set(
        `integration:${orgId}:${post.id}:${date}`,
        JSON.stringify(loadAnalytics),
        'EX',
        !process.env.NODE_ENV || process.env.NODE_ENV === 'development'
          ? 1
          : 3600
      );
      return loadAnalytics;
    } catch (e) {
      // Retry once with a refreshed token
      if (e instanceof RefreshToken && !forceRefresh) {
        return this.checkPostAnalytics(orgId, postId, date, true);
      }
      console.log(e);
    }

    return [];
  }

  async getStatistics(orgId: string, id: string) {
    const getPost = await this.getPostsRecursively(id, true, orgId, true);
    const content = getPost.map((p) => p.content);
    const shortLinksTracking = await this._shortLinkService.getStatistics(
      content
    );

    return {
      clicks: shortLinksTracking,
    };
  }

  async mapTypeToPost(
    body: CreatePostDto,
    organization: string,
    replaceDraft: boolean = false
  ): Promise<CreatePostDto> {
    if (!body?.posts?.every((p) => p?.integration?.id)) {
      throw new BadRequestException('All posts must have an integration id');
    }

    const mappedValues = {
      ...body,
      type: replaceDraft ? 'schedule' : body?.type,
      posts: await Promise.all(
        body?.posts?.map(async (post) => {
          const integration = await this._integrationService.getIntegrationById(
            organization,
            post.integration.id
          );

          if (!integration) {
            throw new BadRequestException(
              `Integration with id ${post.integration.id} not found`
            );
          }

          return {
            type: replaceDraft ? 'schedule' : body?.type,
            ...post,
            settings: {
              ...(post.settings || ({} as any)),
              __type: integration.providerIdentifier,
            },
          };
        }) || []
      ),
    };

    const validationPipe = new ValidationPipe({
      skipMissingProperties: false,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    });

    return await validationPipe.transform(mappedValues, {
      type: 'body',
      metatype: CreatePostDto,
    });
  }

  async getPostsRecursively(
    id: string,
    includeIntegration = false,
    orgId?: string,
    isFirst?: boolean
  ): Promise<PostWithConditionals[]> {
    const post = await this._postRepository.getPost(
      id,
      includeIntegration,
      orgId,
      isFirst
    );

    if (!post) {
      return [];
    }

    return [
      post!,
      ...(post?.childrenPost?.length
        ? await this.getPostsRecursively(
            post?.childrenPost?.[0]?.id,
            false,
            orgId,
            false
          )
        : []),
    ];
  }

  async getPosts(orgId: string, query: GetPostsDto) {
    return this._postRepository.getPosts(orgId, query);
  }

  // the calendar (week, day, month); drafts still being planned on the review
  // board stay off it. getPosts (public API, agent) still returns them.
  async getPostsMinified(orgId: string, query: GetPostsDto) {
    return minifyPosts({
      posts: (await this._postRepository.getPosts(orgId, query, true)).map(
        (post) => ({ ...post, ...this.calendarDetails(post) })
      ),
    });
  }

  async getPostsList(orgId: string, query: GetPostsListDto) {
    // the list view hides planned review drafts like the calendar does
    const list = await this._postRepository.getPostsList(orgId, query, true);
    return minifyPostsList({
      ...list,
      // settings are only read for the details, the list doesn't send them
      posts: list.posts.map(({ settings, ...post }) => ({
        ...post,
        ...this.calendarDetails({ ...post, settings }),
      })),
    });
  }

  // What the calendar shows on a post card: the kind of content (e.g. post or
  // article), and where to open it when the platform kept a published post as
  // a draft. Settings that can't be read just leave both out.
  private calendarDetails(post: {
    state: State;
    settings: string | null;
    releaseId: string | null;
    integration: { providerIdentifier: string };
  }) {
    try {
      const provider = this._integrationManager.getSocialIntegration(
        post.integration.providerIdentifier
      );
      const settings = JSON.parse(post.settings || '{}');
      const draftUrl =
        post.state === State.PUBLISHED
          ? provider?.draftUrl?.(settings, post.releaseId || undefined)
          : undefined;

      return {
        postType: provider?.postType?.(settings),
        ...(draftUrl ? { draftIn: { name: provider.name, url: draftUrl } } : {}),
      };
    } catch {
      return {};
    }
  }

  async updateMedia(id: string, imagesList: any[], convertToJPEG = false) {
    try {
      let imageUpdateNeeded = false;
      const getImageList = await Promise.all(
        (
          await Promise.all(
            (imagesList || []).map(async (p: any) => {
              if (!p.id) {
                return p;
              }

              if (!p.path) {
                imageUpdateNeeded = true;
                return this._mediaService.getMediaById(p.id);
              }

              // the normalizer may have replaced the file after the post was
              // composed; a record still processing publishes the original
              const fresh = await this._mediaService.getMediaById(p.id);
              if (fresh?.status === 'ready' && fresh.path !== p.path) {
                imageUpdateNeeded = true;
                return { ...p, name: fresh.name, path: fresh.path };
              }

              return p;
            })
          )
        )
          .filter((m) => this.isAllowedMediaPath(m?.path))
          .map((m) => {
            // SmallCloud: our own uploads are read from disk, not over HTTP
            const file = localMediaFile(m.path);
            if (file) {
              return {
                ...m,
                url: /^https?:\/\//.test(m.path)
                  ? m.path
                  : process.env.FRONTEND_URL!.replace(/\/+$/, '') +
                    '/uploads' +
                    file.slice(resolve(process.env.UPLOAD_DIRECTORY!).length),
                type: 'image',
                path: file,
              };
            }

            return {
              ...m,
              url:
                m.path.indexOf('http') === -1
                  ? process.env.FRONTEND_URL +
                    '/' +
                    process.env.NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY +
                    m.path
                  : m.path,
              type: 'image',
              path:
                m.path.indexOf('http') === -1
                  ? process.env.UPLOAD_DIRECTORY + m.path
                  : m.path,
            };
          })
          .map(async (m) => {
            if (!convertToJPEG) {
              return m;
            }

            if (hasExtension(m.path, 'png')) {
              imageUpdateNeeded = true;
              // the media url is user-influenced, so it goes through the same
              // SSRF-safe client as the providers' media reads
              // SmallCloud: a local upload is read from disk
              const file = localMediaFile(m.path);
              const imageBuffer = file
                ? readFileSync(file)
                : Buffer.from(
                    (
                      await getSsrfSafeAxios().get(m.url, {
                        responseType: 'arraybuffer',
                      })
                    ).data
                  );

              // Use sharp to get the metadata of the image
              const buffer = await sharp(imageBuffer)
                .jpeg({ quality: 100 })
                .toBuffer();

              const { path, originalname } = await this.storage.uploadFile({
                buffer,
                mimetype: 'image/jpeg',
                size: buffer.length,
                path: '',
                fieldname: '',
                destination: '',
                stream: new Readable(),
                filename: '',
                originalname: '',
                encoding: '',
              });

              return {
                ...m,
                name: originalname,
                url:
                  path.indexOf('http') === -1
                    ? process.env.FRONTEND_URL +
                      '/' +
                      process.env.NEXT_PUBLIC_UPLOAD_STATIC_DIRECTORY +
                      path
                    : path,
                type: 'image',
                path:
                  path.indexOf('http') === -1
                    ? process.env.UPLOAD_DIRECTORY + path
                    : path,
              };
            }

            return m;
          })
      );

      if (imageUpdateNeeded) {
        await this._postRepository.updateImages(
          id,
          JSON.stringify(getImageList)
        );
      }

      return getImageList;
    } catch (err: any) {
      return (imagesList || []).filter((m) =>
        this.isAllowedMediaPath(m?.path)
      );
    }
  }

  // a media path that isn't a remote url is read straight from the worker's
  // disk, so it has to resolve inside UPLOAD_DIRECTORY
  private isAllowedMediaPath(path: unknown) {
    if (typeof path !== 'string' || /^https?:\/\//.test(path)) {
      return true;
    }

    // containing "http" anywhere skips the UPLOAD_DIRECTORY prefix, and the
    // providers would then read it relative to the working directory
    if (path.indexOf('http') > -1) {
      return false;
    }

    const base = resolve(String(process.env.UPLOAD_DIRECTORY));
    const filePath = resolve(process.env.UPLOAD_DIRECTORY + path);
    return filePath.startsWith(base + sep);
  }

  async getPostGroupDebugExport(orgId: string, group: string) {
    const loadAll = await this._postRepository.getPostsByGroup(orgId, group);
    const errors = await this._postRepository.getErrorsByPostIds(
      loadAll.map((p) => p.id)
    );
    const posts = this.arrangePostsByGroup(loadAll, undefined);
    const rootPost = posts[0] as any;

    return {
      type: 'draft' as const,
      shortLink: false,
      date: rootPost.publishDate.toISOString(),
      tags:
        rootPost.tags?.map((t: any) => ({
          value: t.tag.id,
          label: t.tag.name,
        })) || [],
      posts: [
        {
          integration: { id: 'REPLACE_WITH_LOCAL_INTEGRATION_ID' },
          group: rootPost.group,
          settings: JSON.parse(rootPost.settings || '{}'),
          value: posts.map((post) => ({
            content: post.content,
            image: JSON.parse(post.image || '[]'),
            delay: post.delay || 0,
          })),
        },
      ],
      _debug: {
        providerIdentifier: rootPost.integration?.providerIdentifier,
        providerName: rootPost.integration?.name,
        state: rootPost.state,
        error: rootPost.error,
        errors: errors.map((e) => ({
          message: e.message,
          platform: e.platform,
          body: e.body,
          createdAt: e.createdAt,
        })),
        originalGroup: group,
        originalPublishDate: rootPost.publishDate,
        exportedAt: new Date().toISOString(),
      },
    };
  }

  async getPostsByGroup(orgId: string, group: string) {
    const loadAll = await this._postRepository.getPostsByGroup(orgId, group);
    const posts = this.arrangePostsByGroup(loadAll, undefined);
    if (!posts.length) {
      throw new NotFoundException('Post not found');
    }

    const batch = posts[0].batchId
      ? await this._postRepository.getPostsByBatch(
          orgId,
          posts[0].batchId,
          group
        )
      : [];

    // the other channels the post was created with, the editor holds one
    // post per channel, and a channel that repeats differently is its own post
    const siblings = uniqBy(
      Object.values(groupBy(batch, (post) => post.group))
        .map((batchPosts) => this.arrangePostsByGroup(batchPosts, undefined))
        .filter(
          (batchPosts) =>
            batchPosts.length &&
            batchPosts[0].integrationId !== posts[0].integrationId &&
            batchPosts[0].intervalInDays === posts[0].intervalInDays
        ),
      (batchPosts) => batchPosts[0].integrationId
    );

    return {
      ...(await this.groupForEditor(posts)),
      siblings: await Promise.all(
        siblings.map((batchPosts) => this.groupForEditor(batchPosts))
      ),
    };
  }

  // the post as the editor loads it, its channel without the tokens
  private async groupForEditor(
    posts: PostWithConditionals[],
    convertToJPEG = false
  ) {
    return {
      group: posts?.[0]?.group,
      posts: await Promise.all(
        (posts || []).map(async ({ integration, ...post }) => ({
          ...post,
          ...(integration
            ? {
                integration: {
                  id: integration.id,
                  name: integration.name,
                  picture: integration.picture,
                  providerIdentifier: integration.providerIdentifier,
                  profile: integration.profile,
                },
              }
            : {}),
          image: await this.updateMedia(
            post.id,
            JSON.parse(post.image || '[]'),
            convertToJPEG
          ),
        }))
      ),
      integrationPicture: posts[0]?.integration?.picture,
      integration: posts[0].integrationId,
      settings: JSON.parse(posts[0].settings || '{}'),
    };
  }

  arrangePostsByGroup(all: any, parent?: string): PostWithConditionals[] {
    const findAll = all
      .filter((p: any) =>
        !parent ? !p.parentPostId : p.parentPostId === parent
      )
      .map(({ integration, ...all }: any) => ({
        ...all,
        ...(!parent ? { integration } : {}),
      }));

    return [
      ...findAll,
      ...(findAll.length
        ? findAll.flatMap((p: any) => this.arrangePostsByGroup(all, p.id))
        : []),
    ];
  }

  async getPost(orgId: string, id: string, convertToJPEG = false) {
    const posts = await this.getPostsRecursively(id, true, orgId, true);
    if (!posts?.[0]) {
      throw new NotFoundException('Post not found');
    }

    return this.groupForEditor(posts, convertToJPEG);
  }

  async getOldPosts(orgId: string, date: string) {
    return this._postRepository.getOldPosts(orgId, date);
  }

  public async updateTags(orgId: string, post: Post[]): Promise<Post[]> {
    const plainText = JSON.stringify(post);
    const extract = Array.from(
      plainText.match(/\(post:[a-zA-Z0-9-_]+\)/g) || []
    );
    if (!extract.length) {
      return post;
    }

    const ids = (extract || []).map((e) =>
      e.replace('(post:', '').replace(')', '')
    );
    const urls = await this._postRepository.getPostUrls(orgId, ids);
    const replaceTags = (text: string, escape = (url: string) => url) =>
      ids.reduce((acc, value) => {
        const findUrl = urls?.find?.((u) => u.id === value)?.releaseURL || '';
        return acc.replace(new RegExp(`\\(post:${value}\\)`, 'g'), () =>
          escape(findUrl.split(',')[0])
        );
      }, text);

    // the release url is whatever the platform answered, so it only goes where
    // a tag is written, the content and the settings (escaped for their json),
    // and never into the media list, which was validated before this runs
    return post.map((p) => ({
      ...p,
      content: p.content && replaceTags(p.content),
      settings:
        p.settings &&
        replaceTags(p.settings, (url) => JSON.stringify(url).slice(1, -1)),
    }));
  }

  public async checkInternalPlug(
    integration: Integration,
    orgId: string,
    id: string,
    settings: any
  ) {
    const plugs = Object.entries(settings).filter(([key]) => {
      return key.indexOf('plug-') > -1;
    });

    if (plugs.length === 0) {
      return [];
    }

    const parsePlugs = plugs.reduce((all, [key, value]) => {
      const [_, name, identifier] = key.split('--');
      all[name] = all[name] || { name };
      all[name][identifier] = value;
      return all;
    }, {} as any);

    const list: {
      name: string;
      integrations: { id: string }[];
      delay: string;
      active: boolean;
    }[] = Object.values(parsePlugs);

    return (list || []).flatMap((trigger) => {
      return (trigger?.integrations || []).flatMap((int) => ({
        type: 'internal-plug',
        post: id,
        originalIntegration: integration.id,
        integration: int.id,
        plugName: trigger.name,
        orgId: orgId,
        delay: +trigger.delay,
        information: trigger,
      }));
    });
  }

  public async checkPlugs(
    orgId: string,
    providerName: string,
    integrationId: string
  ) {
    const loadAllPlugs = this._integrationManager.getAllPlugs();
    const getPlugs = await this._integrationService.getPlugs(
      orgId,
      integrationId
    );

    const currentPlug = loadAllPlugs.find((p) => p.identifier === providerName);

    return getPlugs
      .filter((plug) => {
        return currentPlug?.plugs?.some(
          (p: any) => p.methodName === plug.plugFunction
        );
      })
      .map((plug) => {
        const runPlug = currentPlug?.plugs?.find(
          (p: any) => p.methodName === plug.plugFunction
        )!;
        return {
          type: 'global',
          plugId: plug.id,
          delay: runPlug.runEveryMilliseconds,
          totalRuns: runPlug.totalRuns,
        };
      });
  }

  async deletePost(orgId: string, group: string) {
    const post = await this._postRepository.deletePost(orgId, group);

    if (post?.id) {
      try {
        const workflows = this._temporalService.client
          .getRawClient()
          ?.workflow.list({
            query: `postId="${post.id}" AND ExecutionStatus="Running"`,
          });

        for await (const executionInfo of workflows) {
          try {
            const workflow =
              await this._temporalService.client.getWorkflowHandle(
                executionInfo.workflowId
              );
            if (
              workflow &&
              (await workflow.describe()).status.name !== 'TERMINATED'
            ) {
              await workflow.terminate();
            }
          } catch (err) {}
        }
      } catch (err) {}

      return { id: post.id };
    }

    return { error: true };
  }

  async countPostsFromDay(orgId: string, date: Date) {
    return this._postRepository.countPostsFromDay(orgId, date);
  }

  getPostByForWebhookId(id: string, integrationId: string) {
    return this._postRepository.getPostByForWebhookId(id, integrationId);
  }

  private reviewStatsConfigured() {
    if (
      process.env.SOCIAL_STATS_WEBHOOK_URL &&
      process.env.SOCIAL_STATS_WEBHOOK_SECRET
    ) {
      return true;
    }
    if (!reviewStatsUnsetLogged) {
      reviewStatsUnsetLogged = true;
      console.log(
        'Review stats wake is off: SOCIAL_STATS_WEBHOOK_URL or SOCIAL_STATS_WEBHOOK_SECRET is not set'
      );
    }
    return false;
  }

  // A published post with a release id that names the published post: not
  // empty, not 'missing', and part of its release URL when it has one (a
  // draft's id with a generic URL is not a release yet; an id connected by
  // hand can come without a URL)
  private isReleased(post: {
    state: State;
    releaseId: string | null;
    releaseURL: string | null;
  }) {
    return (
      post.state === 'PUBLISHED' &&
      !!post.releaseId &&
      post.releaseId !== 'missing' &&
      (!post.releaseURL || post.releaseURL.includes(post.releaseId))
    );
  }

  // a released post with a review card
  private reviewStatsReady(
    post: Awaited<ReturnType<PostsRepository['getReviewStatsPost']>>
  ) {
    return !!post?.review && this.isReleased(post);
  }

  // Starts reviewStatsWorkflow once a reviewed post is confirmed published.
  // One run per post (review-stats_<postId>), never restarted once it ran.
  // No search attributes: startWorkflow terminates every running workflow
  // with the post's postId, and the timers must outlive a republish of
  // post_<postId>. Never fails the publish.
  private async startReviewStats(id: string, publishedAt: Date) {
    try {
      if (!this.reviewStatsConfigured()) {
        return;
      }
      const post = await this._postRepository.getReviewStatsPost(id);
      if (!this.reviewStatsReady(post)) {
        return;
      }

      await this._temporalService.client
        .getRawClient()
        ?.workflow.start('reviewStatsWorkflow', {
          workflowId: `review-stats_${id}`,
          taskQueue: 'main',
          // running or already ran: WorkflowExecutionAlreadyStartedError
          workflowIdConflictPolicy: 'FAIL',
          workflowIdReusePolicy: 'REJECT_DUPLICATE',
          args: [{ postId: id, publishedAt: publishedAt.toISOString() }],
        });
      console.log(
        `Review stats wake started for post ${id}, published ${dayjs(
          publishedAt
        )
          .tz(REVIEW_STATS_LOG_TIMEZONE)
          .format('ddd MMM D, YYYY h:mm A')} ET`
      );
    } catch (err) {
      // already running or already ran for this post
      if (err instanceof WorkflowExecutionAlreadyStartedError) {
        return;
      }
      console.log(`Review stats wake could not start for post ${id}`, err);
    }
  }

  // When each window's stats are due, by the post's publishDate, and whether
  // a snapshot captured since then was ingested (statsUpdatedAt is the newest
  // one's capturedAt). A late snapshot counts: it can't fill the window's
  // numbers anymore, but the wake it answers isn't missing. Null for a post
  // that is not published with a real release.
  reviewStatsDue(
    post: {
      state: State;
      releaseId: string | null;
      releaseURL: string | null;
      publishDate: Date;
    },
    statsUpdatedAt: Date | null
  ) {
    if (!this.isReleased(post)) {
      return null;
    }
    return REVIEW_STATS_WINDOWS.map(({ window, after }) => {
      const dueAt = new Date(post.publishDate.getTime() + after);
      const received = !!statsUpdatedAt && statsUpdatedAt >= dueAt;
      return {
        window,
        dueAt,
        received,
        overdue:
          !received &&
          Date.now() > dueAt.getTime() + REVIEW_STATS_OVERDUE_AFTER,
      };
    });
  }

  // One wake for one window, called by the sendReviewStats activity. Throws
  // on a network error or a non-2xx answer so the activity retries it; the
  // eventId stays the same on every attempt. A post that is gone, or no
  // longer published with a card, is skipped. The first attempt also sends
  // each earlier window that still has no snapshot, once and without retries,
  // so a run already sleeping in reviewStatsWorkflow catches up too. At most
  // three requests of 30s, within the activity's 2 minutes.
  async sendReviewStats(
    postId: string,
    window: string,
    publishedAt: string,
    attempt = 1,
    attempts = 1
  ) {
    const eventId = `review-stats:${postId}:${window}`;
    if (!this.reviewStatsConfigured()) {
      console.log(`Review stats wake ${eventId} skipped: not configured`);
      return;
    }

    const post = await this._postRepository.getReviewStatsPost(postId);
    if (!post || !this.reviewStatsReady(post)) {
      console.log(
        `Review stats wake ${eventId} skipped: the post is no longer published with a review card`
      );
      return;
    }

    if (attempt === 1) {
      const windows =
        this.reviewStatsDue(post, post.review!.statsUpdatedAt) || [];
      const earlier = windows.slice(
        0,
        Math.max(
          windows.findIndex((w) => w.window === window),
          0
        )
      );
      for (const missed of earlier.filter((w) => !w.received)) {
        const { ok, status } = await this.postReviewStats(
          post,
          missed.window,
          publishedAt
        );
        if (ok) {
          console.log(
            `Review stats wake review-stats:${postId}:${missed.window} sent again before the ${window} window`
          );
        } else {
          this.logReviewStatsFailed(postId, missed.window, status, 'catch-up');
        }
      }
    }

    const { ok, status } = await this.postReviewStats(
      post,
      window,
      publishedAt
    );
    if (ok) {
      return { status };
    }

    if (attempt >= attempts) {
      this.logReviewStatsFailed(postId, window, status, 'wake');
    } else {
      console.log(
        `Review stats wake ${eventId} failed on attempt ${attempt} of ${attempts}: ${status}`
      );
    }
    throw new Error(`Review stats wake ${eventId} failed: ${status}`);
  }

  // One wake on demand (POST /public/v1/reviews/:postId/stats-wake), to test
  // the receiver or send a missed window again: one request, no retries.
  // publishedAt is the post's publishDate, as Post has no published timestamp.
  async wakeReviewStats(orgId: string, postId: string, window: string) {
    const post = await this._postRepository.getReviewStatsPost(postId, orgId);
    if (!post?.review) {
      throw new NotFoundException('Review not found');
    }
    if (!this.reviewStatsReady(post)) {
      throw new UnprocessableEntityException(
        'The post is not published with a release id, so it has no stats to read'
      );
    }
    if (!this.reviewStatsConfigured()) {
      throw new UnprocessableEntityException(
        'The stats wake is not configured on this instance'
      );
    }

    const { ok, status } = await this.postReviewStats(
      post,
      window,
      post.publishDate.toISOString()
    );
    if (!ok) {
      this.logReviewStatsFailed(postId, window, status, 'manual');
    }
    return {
      postId,
      window,
      eventId: `review-stats:${postId}:${window}`,
      delivered: ok,
      // the receiver's HTTP status, null when it never answered
      status: typeof status === 'number' ? status : null,
      error: typeof status === 'number' ? null : status,
    };
  }

  // The line to alert on when a wake is given up; keep its format stable.
  // Never the URL, the key or the token.
  private logReviewStatsFailed(
    postId: string,
    window: string,
    status: number | string,
    source: 'wake' | 'catch-up' | 'manual'
  ) {
    console.error(
      `Review stats wake FAILED post=${postId} window=${window} status=${status} eventId=review-stats:${postId}:${window} source=${source}`
    );
  }

  // Signs and sends one wake. status is the receiver's HTTP status, or an
  // error code when it never answered. The error's message is left out: it
  // can quote the URL or the Authorization header.
  private async postReviewStats(
    post: NonNullable<
      Awaited<ReturnType<PostsRepository['getReviewStatsPost']>>
    >,
    window: string,
    publishedAt: string
  ): Promise<{ ok: boolean; status: number | string }> {
    const eventId = `review-stats:${post.id}:${window}`;
    const sentAt = new Date();
    const body = JSON.stringify({
      eventId,
      postId: post.id,
      reviewId: post.review!.id,
      window,
      tweetId: post.releaseId,
      releaseUrl: post.releaseURL,
      publishedAt,
      sentAt: sentAt.toISOString(),
    });

    try {
      // Standard Webhooks: a whsec_ key is base64 after the prefix, any other
      // key is used as its own bytes
      const secret = process.env.SOCIAL_STATS_WEBHOOK_SECRET!;
      const signer = secret.startsWith('whsec_')
        ? new Webhook(secret)
        : new Webhook(Buffer.from(secret, 'utf8'), { format: 'raw' });
      const token = process.env.SOCIAL_STATS_WEBHOOK_TOKEN;

      // not the SSRF-safe fetch: this URL is set in env by hand and may be
      // on the tailnet
      const response = await fetch(process.env.SOCIAL_STATS_WEBHOOK_URL!, {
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
      return { ok: response.ok, status: response.status };
    } catch (err) {
      const { name, cause } = err as Error & { cause?: { code?: string } };
      return { ok: false, status: cause?.code || name || 'Error' };
    }
  }

  async startWorkflow(
    taskQueue: string,
    postId: string,
    orgId: string,
    state: State
  ) {
    try {
      const workflows = this._temporalService.client
        .getRawClient()
        ?.workflow.list({
          query: `postId="${postId}" AND ExecutionStatus="Running"`,
        });

      for await (const executionInfo of workflows) {
        try {
          const workflow = await this._temporalService.client.getWorkflowHandle(
            executionInfo.workflowId
          );
          if (
            workflow &&
            (await workflow.describe()).status.name !== 'TERMINATED'
          ) {
            await workflow.terminate();
          }
        } catch (err) {}
      }
    } catch (err) {}

    if (state === 'DRAFT') {
      return;
    }

    try {
      await this._temporalService.client
        .getRawClient()
        ?.workflow.start('postWorkflowV112', {
          workflowId: `post_${postId}`,
          taskQueue: 'main',
          workflowIdConflictPolicy: 'TERMINATE_EXISTING',
          args: [
            {
              taskQueue: taskQueue,
              postId: postId,
              organizationId: orgId,
            },
          ],
          typedSearchAttributes: new TypedSearchAttributes([
            {
              key: postIdSearchParam,
              value: postId,
            },
            {
              key: organizationId,
              value: orgId,
            },
          ]),
        });
    } catch (err) {}
  }

  /**
   * Server-side validation that used to live on the client (`checkValidity` +
   * the manage modal loop). Runs the provider's settings DTO validation, the
   * provider `checkValidity` (media rules) and the empty-content / too-long
   * character checks. Returns one result per post so the frontend can show the
   * same toasts it did before — and so `/posts` can refuse to create invalid
   * posts.
   */
  async validatePosts(
    orgId: string,
    posts: Array<{
      integration: { id: string };
      value: Array<{
        content?: string;
        image?: Array<{ path: string; thumbnail?: string }>;
      }>;
      settings?: any;
    }>
  ) {
    return Promise.all(
      (posts || []).map(async (post) => {
        const integration = await this._integrationService.getIntegrationById(
          orgId,
          post?.integration?.id
        );

        if (!integration) {
          throw new BadRequestException(
            `Integration with id ${post?.integration?.id} not found`
          );
        }

        const provider = this._integrationManager.getSocialIntegration(
          integration.providerIdentifier
        );

        let additionalSettings: any[] = [];
        try {
          additionalSettings = JSON.parse(
            integration.additionalSettings || '[]'
          );
        } catch {
          additionalSettings = [];
        }

        const settings = post.settings || {};
        const media = (post.value || []).map((p) => p.image || []);

        // Settings DTO validation — mirrors the client `form.trigger()`.
        let valid = true;
        let settingsError = '';
        if (provider?.dto) {
          const instance = plainToInstance(provider.dto, settings, {
            enableImplicitConversion: false,
          });
          const validationErrors = await validate(instance as object, {
            skipMissingProperties: false,
          });
          settingsError = this.firstValidationError(validationErrors);
          valid = validationErrors.length === 0;
        }

        // Provider-specific media validation (the old client `checkValidity`).
        let errors: string | true = true;
        try {
          errors = await provider.checkValidity(
            media,
            settings,
            additionalSettings
          );
        } catch (err: any) {
          errors = err?.message || 'Invalid media';
        }

        const maximumCharacters = provider.maxLength(
          additionalSettings,
          settings
        );

        const emptyContent = (post.value || []).some((a) => {
          const strip = stripHtmlValidation('normal', a.content || '', true);
          const length = countLength(integration.providerIdentifier, strip);
          return length === 0 && (a.image || []).length === 0;
        });

        const tooLong = (post.value || []).some((a) => {
          const strip = stripHtmlValidation('normal', a.content || '', true);
          const counted = countLength(integration.providerIdentifier, strip);
          return counted > (maximumCharacters || 1000000);
        });

        return {
          id: integration.id,
          identifier: integration.providerIdentifier,
          name: integration.name,
          valid,
          settingsError,
          errors,
          emptyContent,
          tooLong,
          maximumCharacters,
        };
      })
    );
  }

  /** Returns the first class-validator message (incl. nested children), or ''. */
  private firstValidationError(errors: any[]): string {
    for (const e of errors || []) {
      if (e?.constraints) {
        return Object.values(e.constraints as Record<string, string>)[0] || '';
      }
      const child = e?.children?.length
        ? this.firstValidationError(e.children)
        : '';
      if (child) {
        return child;
      }
    }
    return '';
  }

  // A reply he sent or scheduled (REVIEW_REPLY_SETTING in its stored settings)
  // can't be saved over: the save would drop what makes it a reply, and it
  // would go out as a post of its own (SMA-84).
  private guardSentReply(post: { settings?: string | null } | null) {
    let settings: Record<string, any> = {};
    try {
      settings = JSON.parse(post?.settings || '{}') || {};
    } catch (err) {}
    if (settings[REVIEW_REPLY_SETTING]) {
      throw new BadRequestException(
        'This post is a reply to another post, it can only be changed on the Replies page'
      );
    }
  }

  // A schedule-type save targeting an already-PUBLISHED post republishes it to
  // the platform: require the explicit `republish` opt-in instead. The message
  // doubles as the confirmation dialog for API/MCP automation.
  private guardAgainstRepublish(
    post: {
      state: State;
      publishDate: Date;
      integration?: { providerIdentifier: string };
    } | null,
    source: 'createPost' | 'changeDate' | 'publishNow'
  ) {
    if (post?.state !== 'PUBLISHED') {
      return;
    }

    // publishing now from the preview has no republish opt-in
    if (source === 'publishNow') {
      throw new BadRequestException(
        `This post was already published on ${dayjs
          .utc(post.publishDate)
          .format('YYYY-MM-DD HH:mm')} UTC.`
      );
    }

    const howToUpdate =
      source === 'createPost' ? `use type 'update'` : `use action 'update'`;

    throw new BadRequestException(
      `This post was already published on ${dayjs
        .utc(post.publishDate)
        .format(
          'YYYY-MM-DD HH:mm'
        )} UTC. Saving it this way would publish it again to ${
        post.integration?.providerIdentifier || 'the channel'
      }. To edit without republishing, ${howToUpdate}. To intentionally publish again, pass republish: true.`
    );
  }

  // keepLinks: the review board's reply cards keep their links on a channel
  // that strips them (STRIP_LINKS_FROM_X_POSTS); every other caller leaves it
  // off.
  async createPost(
    orgId: string,
    body: CreatePostDto,
    creationMethod: CreationMethod,
    keepGroup = false,
    keepLinks = false
  ): Promise<any[]> {
    const postList = [];
    const batchId = uuidv4();
    for (const post of body.posts) {
      // the posts to update can't belong to another organization, an id that
      // doesn't exist yet is a new post (the editor makes one for every post)
      const postIds = [
        ...new Set((post.value || []).map((p) => p.id).filter(Boolean)),
      ];
      if (
        postIds.length &&
        (await this._postRepository.countPostsOfOtherOrganizations(
          orgId,
          postIds
        ))
      ) {
        throw new NotFoundException('Post not found');
      }
      if (post.value?.[0]?.id) {
        const stored = await this._postRepository.getPostById(
          post.value[0].id,
          orgId
        );
        this.guardSentReply(stored);
        if (
          (body.type === 'schedule' || body.type === 'now') &&
          !body.republish
        ) {
          this.guardAgainstRepublish(stored, 'createPost');
        }
      }
      const provider = this._integrationManager.getSocialIntegration(
        (post.settings as any)?.__type
      );
      const removeLinks = !keepLinks && !!provider?.stripLinks?.();
      // only the review board's Send sets it, never what a client saves
      if (post.settings) {
        delete (post.settings as any)[REVIEW_REPLY_SETTING];
      }

      const messages = (post.value || []).map((p) => p.content);
      // No point shortlinking links on platforms that strip them out anyway
      const updateContent =
        !body.shortLink || removeLinks
          ? messages
          : await this._shortLinkService.convertTextToShortLinks(
              orgId,
              messages
            );

      post.value = (post.value || []).map((p, i) => ({
        ...p,
        content: removeLinks ? stripLinks(updateContent[i]) : updateContent[i],
      }));

      const { posts } = await this._postRepository.createOrUpdatePost(
        body.type,
        orgId,
        body.type === 'now'
          ? dayjs().format('YYYY-MM-DDTHH:mm:00')
          : post.date || body.date,
        post,
        body.tags,
        creationMethod,
        body.inter,
        keepGroup,
        batchId
      );

      if (!posts?.length) {
        return [] as any[];
      }

      const existingIds = (post.value || []).map((p) => p.id).filter(Boolean);
      await this.detachStaleAnchors(
        posts.filter((p) => existingIds.includes(p.id))
      );

      if (body.type !== 'update') {
        this.startWorkflow(
          post.settings.__type.split('-')[0].toLowerCase(),
          posts[0].id,
          orgId,
          posts[0].state
        ).catch((err) => {});
      }

      Sentry.metrics.count('post_created', 1);
      postList.push({
        postId: posts[0].id,
        integration: post.integration.id,
      });
    }

    return postList;
  }

  // Update ONLY the provider settings of a not-yet-published post (scheduled or
  // draft). The passed keys are merged into the existing settings; content and
  // publish date stay as they are, so the running publish workflow is left
  // untouched (type "update"). Shared by the agent/MCP tool and the public API
  // PUT /posts/:id/settings so both go through one path.
  async updatePostSettings(
    orgId: string,
    postId: string,
    settings: Record<string, any>,
    creationMethod: CreationMethod
  ): Promise<{ postId: string; publishDate: string }> {
    // Ordered as post -> comments, root includes integration and tags.
    const ordered = await this.getPostsRecursively(postId, true, orgId, true);

    const [root] = ordered;
    if (!root) {
      throw new NotFoundException('Post not found');
    }

    if (root.parentPostId) {
      throw new BadRequestException(
        'This id belongs to a comment, pass the id of the main post'
      );
    }

    if (root.state !== 'QUEUE' && root.state !== 'DRAFT') {
      throw new BadRequestException(
        'Only scheduled posts that were not published yet (or drafts) can be updated'
      );
    }

    if (
      root.state === 'QUEUE' &&
      dayjs.utc(root.publishDate).isBefore(dayjs.utc())
    ) {
      throw new BadRequestException(
        'The publish time of this post already passed, it cannot be updated'
      );
    }

    const integration = (root as any).integration;

    let existingSettings: Record<string, any>;
    try {
      existingSettings = JSON.parse(root.settings || '{}');
    } catch (err) {
      existingSettings = {};
    }

    // Merge: only the passed keys change, everything else stays.
    const mergedSettings = {
      ...existingSettings,
      ...(settings || {}),
      __type: integration.providerIdentifier,
    };

    // Keep the existing content/ids so the posts are updated in place (the
    // workflow identity is preserved) - only the settings differ.
    const value = ordered.map((p) => {
      let image = [];
      try {
        image = JSON.parse(p.image || '[]');
      } catch (err) {}
      return {
        id: p.id,
        content: p.content,
        delay: p.delay || 0,
        image,
      };
    });

    // Same server-side validation as the dashboard / public create route.
    const [validation] = await this.validatePosts(orgId, [
      {
        integration: { id: integration.id },
        settings: mergedSettings,
        value: value.map((p) => ({ content: p.content, image: p.image })),
      },
    ]);

    if (validation.emptyContent) {
      throw new BadRequestException(
        `${validation.name}: Your post should have at least one character or one image.`
      );
    }

    if (root.state !== 'DRAFT') {
      if (!validation.valid) {
        throw new BadRequestException(
          `${validation.name}: ${
            validation.settingsError || 'Please fix your settings'
          }`
        );
      }

      if (validation.errors !== true) {
        throw new BadRequestException(
          `${validation.name}: ${validation.errors}`
        );
      }

      if (validation.tooLong) {
        throw new BadRequestException(
          `${validation.name}: The maximum characters is ${validation.maximumCharacters}`
        );
      }
    }

    const date = dayjs.utc(root.publishDate).format('YYYY-MM-DDTHH:mm:ss');

    const [output] = await this.createPost(
      orgId,
      {
        date,
        // Settings-only update: keep the current state and leave the running
        // publish workflow alone.
        type: 'update',
        shortLink: false,
        tags: ((root as any).tags || []).map((t: any) => ({
          value: t.tag.name,
          label: t.tag.name,
        })),
        posts: [
          {
            integration,
            group: root.group,
            settings: mergedSettings,
            value,
          },
        ],
      } as any,
      creationMethod,
      // Keep the group stable: a client may have the calendar open while the
      // settings are updated out of band, and the calendar links posts by group.
      true
    );

    if (!output) {
      throw new BadRequestException('Failed to update the post');
    }

    return {
      postId: output.postId,
      publishDate: date,
    };
  }

  async separatePosts(content: string, len: number) {
    return this._openaiService.separatePosts(content, len);
  }

  async changeState(id: string, state: State, err?: any, body?: any) {
    return this._postRepository.changeState(id, state, err, body);
  }

  async changePostStatus(
    orgId: string,
    id: string,
    status: 'draft' | 'schedule'
  ) {
    const getPostById = await this._postRepository.getPostById(id, orgId);
    if (!getPostById) {
      throw new BadRequestException('Post not found');
    }

    const state: State = status === 'draft' ? 'DRAFT' : 'QUEUE';
    await this._postRepository.changeState(id, state);

    try {
      await this.startWorkflow(
        getPostById.integration.providerIdentifier.split('-')[0].toLowerCase(),
        getPostById.id,
        orgId,
        state
      );
    } catch (err) {}

    return { id, state };
  }

  // Whether a post can be published right now from its preview: a draft, a
  // failed post (retry) or a scheduled post whose time hasn't come. A queued
  // post past its time is already being published, and a published post is
  // never republished from here. `draftIn` names the platform when these
  // settings only save a draft there (e.g. an X article saved as a draft).
  async getPublishNow(orgId: string, id: string) {
    const post = await this._postRepository.getPostById(id, orgId);
    if (!post || post.deletedAt || post.parentPostId) {
      throw new NotFoundException('Post not found');
    }

    // same rule as the conditional write in PostsRepository.publishNow
    const canPublish =
      post.state === State.DRAFT ||
      post.state === State.ERROR ||
      (post.state === State.QUEUE && dayjs(post.publishDate).isAfter(dayjs()));

    let draftIn: string | undefined;
    try {
      const provider = this._integrationManager.getSocialIntegration(
        post.integration.providerIdentifier
      );
      draftIn = provider?.draftUrl?.(JSON.parse(post.settings || '{}'))
        ? provider.name
        : undefined;
    } catch {
      draftIn = undefined;
    }

    return {
      id: post.id,
      state: post.state,
      publishDate: post.publishDate,
      canPublish,
      ...(draftIn ? { draftIn } : {}),
    };
  }

  // Before the review board sends a reply card (SMA-69): a cheap lookup of the
  // post it answers on the channel, then the settings that make the post a
  // reply to it (the channel's replySettings, plus REVIEW_REPLY_SETTING so
  // its links are kept). A target that is deleted or can't be reached, or a
  // channel that can't reply, is a 422 and nothing is sent.
  async prepareReply(orgId: string, integrationId: string, targetId: string) {
    const integration = await this._integrationService.getIntegrationById(
      orgId,
      integrationId
    );
    if (!integration || integration.deletedAt || integration.disabled) {
      throw new UnprocessableEntityException(
        'The channel of this reply is not connected'
      );
    }
    const provider = this._integrationManager.getSocialIntegration(
      integration.providerIdentifier
    );
    if (!provider?.replySettings || !provider.replyTargetExists) {
      throw new UnprocessableEntityException(
        `${provider?.name || 'This channel'} can't send replies`
      );
    }

    // an expired token is refreshed as in checkPostAnalytics
    let token = integration.token;
    if (dayjs(integration.tokenExpiration).isBefore(dayjs())) {
      // a refresh that throws is a 422 too, not a 500
      const data = await this._refreshIntegrationService
        .refresh(integration)
        .catch(() => false as const);
      if (!data || !data.accessToken) {
        if (data) {
          await this._integrationService.disconnectChannel(orgId, integration);
        }
        throw new UnprocessableEntityException(
          'The channel of this reply needs to be reconnected'
        );
      }
      token = data.accessToken;
      if (provider.refreshWait) {
        await timer(10000);
      }
    }

    let found = false;
    try {
      found = await provider.replyTargetExists(token, targetId, integration);
    } catch (err) {
      console.log(`Reply target ${targetId} could not be read`, err);
      throw new UnprocessableEntityException(
        `The post this replies to (${targetId}) could not be reached on ${provider.name}, nothing was sent`
      );
    }
    if (!found) {
      throw new UnprocessableEntityException(
        `The post this replies to (${targetId}) was deleted or is not visible on ${provider.name}, nothing was sent`
      );
    }

    return {
      ...provider.replySettings(targetId),
      [REVIEW_REPLY_SETTING]: true,
    };
  }

  // Publishes a draft, failed or scheduled post now, with the same workflow
  // as the editor's Post now. Refuses a published post (no republish here)
  // and one that is already being published. With holdSeconds the workflow
  // sleeps that long first, so cancelHold can still take the post back.
  async publishNow(orgId: string, id: string, holdSeconds = 0) {
    const post = await this._postRepository.getPostById(id, orgId);
    if (!post || post.deletedAt || post.parentPostId) {
      throw new NotFoundException('Post not found');
    }

    this.guardAgainstRepublish(post, 'publishNow');

    if (!(await this._postRepository.publishNow(orgId, id, holdSeconds))) {
      throw new ConflictException(
        'This post is already being published, refresh to see its status.'
      );
    }

    try {
      await this.startWorkflow(
        post.integration.providerIdentifier.split('-')[0].toLowerCase(),
        post.id,
        orgId,
        'QUEUE'
      );
    } catch (err) {}

    return { id: post.id, state: State.QUEUE };
  }

  // Undo of a publishNow with a hold: the post is a draft again, or a 409
  // when its send has started (or is about to, within marginSeconds). The
  // write alone stops the send; the workflow is then ended by its id, because
  // startWorkflow's search may not list a run this young yet.
  async cancelHold(orgId: string, id: string, marginSeconds: number) {
    if (!(await this._postRepository.cancelHold(orgId, id, marginSeconds))) {
      throw new ConflictException(
        'Too late to undo: this post is already being sent.'
      );
    }

    try {
      await this._temporalService.client
        .getRawClient()
        ?.workflow.getHandle(`post_${id}`)
        .terminate('Undo');
    } catch (err) {}

    return { id, state: State.DRAFT };
  }

  // the message to show for a failed post, null when there is none to show
  publishError(error?: string | null) {
    return this._postRepository.curatedError(error);
  }

  async changeDate(
    orgId: string,
    id: string,
    date: string,
    action: 'schedule' | 'update' = 'schedule',
    republish = false
  ) {
    const getPostById = await this._postRepository.getPostById(id, orgId);

    if (action === 'schedule' && !republish) {
      this.guardAgainstRepublish(getPostById, 'changeDate');
    }

    // schedule: Set status to QUEUE and change date (reschedule the post)
    // update: Just change the date without changing the status
    const newDate = await this._postRepository.changeDate(
      orgId,
      id,
      date,
      getPostById.state === 'DRAFT',
      action
    );

    if (action === 'schedule') {
      try {
        await this.startWorkflow(
          getPostById.integration.providerIdentifier
            .split('-')[0]
            .toLowerCase(),
          getPostById.id,
          orgId,
          getPostById.state === 'DRAFT' ? 'DRAFT' : 'QUEUE'
        );
      } catch (err) {}
    }

    return newDate;
  }

  async generatePostsDraft(orgId: string, body: CreateGeneratedPostsDto) {
    const getAllIntegrations = (
      await this._integrationService.getIntegrationsList(orgId)
    ).filter((f) => !f.disabled && f.providerIdentifier !== 'reddit');

    // const posts = chunk(body.posts, getAllIntegrations.length);
    const allDates = dayjs()
      .isoWeek(body.week)
      .year(body.year)
      .startOf('isoWeek');

    const dates = [...new Array(7)].map((_, i) => {
      return allDates.add(i, 'day').format('YYYY-MM-DD');
    });

    const findTime = (): string => {
      const totalMinutes = Math.floor(Math.random() * 144) * 10;

      // Convert total minutes to hours and minutes
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;

      // Format hours and minutes to always be two digits
      const formattedHours = hours.toString().padStart(2, '0');
      const formattedMinutes = minutes.toString().padStart(2, '0');
      const randomDate =
        shuffle(dates)[0] + 'T' + `${formattedHours}:${formattedMinutes}:00`;

      if (dayjs(randomDate).isBefore(dayjs())) {
        return findTime();
      }

      return randomDate;
    };

    for (const integration of getAllIntegrations) {
      for (const toPost of body.posts) {
        const group = makeId(10);
        const randomDate = findTime();

        await this.createPost(
          orgId,
          {
            type: 'draft',
            date: randomDate,
            order: '',
            shortLink: false,
            tags: [],
            posts: [
              {
                group,
                integration: {
                  id: integration.id,
                },
                settings: {
                  __type: integration.providerIdentifier as any,
                  title: '',
                  tags: [],
                  subreddit: [],
                },
                value: [
                  ...toPost.list.map((l) => ({
                    id: '',
                    content: l.post,
                    delay: 0,
                    image: [],
                  })),
                  {
                    id: '',
                    delay: 0,
                    content: `Check out the full story here:\n${
                      body.postId || body.url
                    }`,
                    image: [],
                  },
                ],
              },
            ],
          },
          'WEB'
        );
      }
    }
  }

  findAllExistingCategories() {
    return this._postRepository.findAllExistingCategories();
  }

  findAllExistingTopicsOfCategory(category: string) {
    return this._postRepository.findAllExistingTopicsOfCategory(category);
  }

  findPopularPosts(category: string, topic?: string) {
    return this._postRepository.findPopularPosts(category, topic);
  }

  async findFreeDateTime(orgId: string, integrationId?: string) {
    const findTimes = await this._integrationService.findFreeDateTime(
      orgId,
      integrationId
    );
    return this.findFreeDateTimeRecursive(
      orgId,
      findTimes.length ? findTimes : [120, 400, 700],
      dayjs.utc().startOf('day'),
      0
    );
  }

  async createPopularPosts(post: {
    category: string;
    topic: string;
    content: string;
    hook: string;
  }) {
    return this._postRepository.createPopularPosts(post);
  }

  private async findFreeDateTimeRecursive(
    orgId: string,
    times: number[],
    date: dayjs.Dayjs,
    daysChecked: number
  ): Promise<string> {
    // stop searching after a year so an empty times list can never recurse forever
    if (daysChecked > 365) {
      return date
        .clone()
        .add(times[0] || 0, 'minutes')
        .format('YYYY-MM-DDTHH:mm:00');
    }

    const list = await this._postRepository.getPostsCountsByDates(
      orgId,
      times,
      date
    );

    if (!list.length) {
      return this.findFreeDateTimeRecursive(
        orgId,
        times,
        date.add(1, 'day'),
        daysChecked + 1
      );
    }

    const num = list.reduce<null | number>((prev, curr) => {
      if (prev === null || prev > curr) {
        return curr;
      }
      return prev;
    }, null) as number;

    return date.clone().add(num, 'minutes').format('YYYY-MM-DDTHH:mm:00');
  }

  async getComments(previewId: string) {
    const posts = await this.getPostsRecursively(previewId, false);
    const comments = await this._postRepository.getCommentsForPosts(
      posts.map((p) => p.id)
    );

    return comments.map((comment) => ({
      id: comment.id,
      postId: comment.postId,
      parentId: comment.parentId,
      content: comment.content,
      anchorStart: comment.anchorStart,
      anchorEnd: comment.anchorEnd,
      anchorQuote: comment.anchorQuote,
      resolvedAt: comment.resolvedAt,
      createdAt: comment.createdAt,
      name: comment.userId
        ? [comment.user?.name, comment.user?.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || null
        : comment.displayName,
    }));
  }

  async createPublicComment(
    previewId: string,
    body: CreatePublicCommentDto,
    userId: string | null,
    ip: string
  ) {
    const posts = await this.getPostsRecursively(previewId, false);
    if (!posts.length) {
      throw new NotFoundException('Post not found');
    }

    let post = body.postId ? posts.find((p) => p.id === body.postId) : posts[0];
    if (!post) {
      throw new BadRequestException('Post does not belong to this preview');
    }

    if (!userId) {
      if (!body.displayName?.trim()) {
        throw new BadRequestException('Name is required');
      }
      await this.verifyRecaptcha(body.recaptchaToken, ip);
    }

    const hasStart = typeof body.anchorStart === 'number';
    const hasEnd = typeof body.anchorEnd === 'number';
    if (hasStart !== hasEnd) {
      throw new BadRequestException('Both anchor offsets are required');
    }

    if (body.parentId) {
      const parent = await this._postRepository.getCommentById(body.parentId);
      if (!parent || !posts.some((p) => p.id === parent.postId)) {
        throw new BadRequestException('Parent comment not found');
      }
      if (parent.parentId) {
        throw new BadRequestException(
          'Replies can only be added to a root comment'
        );
      }
      if (hasStart || body.anchorQuote) {
        throw new BadRequestException('Replies cannot be anchored');
      }
      post = posts.find((p) => p.id === parent.postId)!;
    }

    if (hasStart) {
      const plainText = postContentPlainText(post.content);
      if (
        body.anchorStart! < 0 ||
        body.anchorStart! >= body.anchorEnd! ||
        body.anchorEnd! > plainText.length
      ) {
        throw new BadRequestException('Anchor is out of range');
      }
      if (
        body.anchorQuote !== plainText.slice(body.anchorStart!, body.anchorEnd!)
      ) {
        throw new BadRequestException('Anchor does not match the post text');
      }
    }

    return this._postRepository.createComment(
      post.organizationId,
      userId,
      post.id,
      body.content,
      {
        displayName: userId ? undefined : body.displayName!.trim(),
        parentId: body.parentId,
        anchorStart: hasStart ? body.anchorStart : undefined,
        anchorEnd: hasStart ? body.anchorEnd : undefined,
        anchorQuote: hasStart ? body.anchorQuote : undefined,
      }
    );
  }

  private async verifyRecaptcha(token: string | undefined, ip: string) {
    if (!process.env.RECAPTCHA_SECRET_KEY) {
      return;
    }

    if (!token) {
      throw new BadRequestException('Captcha verification failed');
    }

    const result = await (
      await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: process.env.RECAPTCHA_SECRET_KEY,
          response: token,
          remoteip: ip,
        }),
      })
    ).json();

    if (!result?.success) {
      throw new BadRequestException('Captcha verification failed');
    }
  }

  async resolveComment(orgId: string, commentId: string, resolved: boolean) {
    const comment = await this._postRepository.getCommentById(commentId);
    if (!comment || comment.post.organizationId !== orgId) {
      throw new NotFoundException('Comment not found');
    }
    if (comment.parentId) {
      throw new BadRequestException('Only root comments can be resolved');
    }

    return this._postRepository.setCommentResolved(
      commentId,
      resolved ? new Date() : null
    );
  }

  // A comment anchored to a span of text keeps its quote but loses the
  // highlight once the span no longer reads the same on the new content.
  async detachStaleAnchors(posts: { id: string; content: string }[]) {
    for (const post of posts) {
      const anchored = await this._postRepository.getAnchoredCommentsForPost(
        post.id
      );
      if (!anchored.length) {
        continue;
      }

      const plainText = postContentPlainText(post.content);
      const stale = anchored
        .filter(
          (c) => c.anchorQuote !== plainText.slice(c.anchorStart!, c.anchorEnd!)
        )
        .map((c) => c.id);

      if (stale.length) {
        await this._postRepository.detachAnchorsForPost(post.id, stale);
      }
    }
  }

  getTags(orgId: string) {
    return this._postRepository.getTags(orgId);
  }

  createTag(orgId: string, body: CreateTagDto) {
    return this._postRepository.createTag(orgId, body);
  }

  editTag(id: string, orgId: string, body: CreateTagDto) {
    return this._postRepository.editTag(id, orgId, body);
  }

  deleteTag(id: string, orgId: string) {
    return this._postRepository.deleteTag(id, orgId);
  }
}
