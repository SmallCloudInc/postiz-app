import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { PlanDayDto } from '@gitroom/nestjs-libraries/dtos/reviews/plan.day.dto';
import { PlanRepliesDto } from '@gitroom/nestjs-libraries/dtos/reviews/plan.replies.dto';
import { GetReviewDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.review.dto';
import { GetReviewsRangeDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.reviews.range.dto';
import { IngestStatsDto } from '@gitroom/nestjs-libraries/dtos/reviews/ingest.stats.dto';
import { StatsWakeDto } from '@gitroom/nestjs-libraries/dtos/reviews/stats.wake.dto';

// Review board routes for the API key: plan, read, ingest and wake Social for
// stats. Approving and scheduling stay on the session-authenticated routes.
@ApiTags('Public API')
@Controller('/public/v1/reviews')
export class PublicReviewsController {
  constructor(private _reviewsService: ReviewsService) {}

  @Post('/plan-day')
  @CheckPolicies([AuthorizationActions.Create, Sections.POSTS_PER_MONTH])
  planDay(@GetOrgFromRequest() org: Organization, @Body() body: PlanDayDto) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.planDay(org.id, body);
  }

  // reply suggestions for an ET day: plan, re-plan or remove reply cards,
  // never dismiss, send or schedule them
  @Post('/plan-replies')
  @CheckPolicies([AuthorizationActions.Create, Sections.POSTS_PER_MONTH])
  planReplies(
    @GetOrgFromRequest() org: Organization,
    @Body() body: PlanRepliesDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.planReplies(org.id, body);
  }

  @Get()
  getReview(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetReviewDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.getReview(org.id, query);
  }

  // every card of up to 62 ET days, a page at a time; read-only
  @Get('/range')
  getReviewsRange(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetReviewsRangeDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.getReviewsRange(org.id, query);
  }

  @Post('/ingest-stats')
  ingestStats(
    @GetOrgFromRequest() org: Organization,
    @Body() body: IngestStatsDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.ingestStats(org.id, body);
  }

  // sends one stats wake now for a published card, to test Social's webhook
  // or send a missed window again
  @Post('/:postId/stats-wake')
  wakeStats(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Query() query: StatsWakeDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._reviewsService.wakeStats(org.id, postId, query);
  }
}
