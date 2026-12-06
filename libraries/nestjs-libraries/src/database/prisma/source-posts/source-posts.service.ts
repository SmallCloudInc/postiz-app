import { Injectable } from '@nestjs/common';
import { timer } from '@gitroom/helpers/utils/timer';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationManager } from '@gitroom/nestjs-libraries/integrations/integration.manager';
import { SourcePost } from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

// seconds a post is kept in Redis, and one that is deleted or hidden
const POST_TTL = 24 * 3600;
const MISSING_TTL = 3600;
// the longest a page waits for the platform
const WAIT_MS = 5000;

// Someone else's public post, to show it on the desk (SMA-104). The channel
// only says which platform to ask: its token isn't used. A post is kept in
// Redis for a day; the database never holds it.
@Injectable()
export class SourcePostsService {
  constructor(
    private _integrationService: IntegrationService,
    private _integrationManager: IntegrationManager
  ) {}

  // Null when the post can't be shown: deleted, hidden, or the platform
  // doesn't answer in time.
  async getSourcePost(
    orgId: string,
    integrationId: string,
    postId: string
  ): Promise<SourcePost | null> {
    const integration = await this._integrationService.getIntegrationById(
      orgId,
      integrationId
    );
    const provider = this._integrationManager.getSocialIntegration(
      integration?.providerIdentifier || ''
    );
    if (!provider?.sourcePost) {
      return null;
    }

    const key = `sourcePost:${provider.identifier}:${postId}`;
    // a read that comes in after the wait is still kept for the next time
    const read = async (): Promise<SourcePost | null> => {
      try {
        const cached = await ioRedis.get(key);
        if (cached) {
          return JSON.parse(cached);
        }
        const post = (await provider.sourcePost!(postId)) || null;
        await ioRedis
          .set(key, JSON.stringify(post), 'EX', post ? POST_TTL : MISSING_TTL)
          .catch(() => undefined);
        return post;
      } catch (err) {
        console.log(
          `Source post ${postId} could not be read: ${(err as Error)?.message}`
        );
        return null;
      }
    };
    return Promise.race([read(), timer(WAIT_MS).then(() => null)]);
  }
}
