import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { GetWeeklyReviewDto } from '@gitroom/nestjs-libraries/dtos/weekly-reviews/get.weekly.review.dto';

// Weekly reviews of the growth desk for the API key (Social): push the
// week's payload, read it back with the verified figures he entered. The PUT
// body is checked by the service against PutWeeklyReviewDto, so a verified*
// field or an unknown one is refused in the same 422 rather than dropped.
@ApiTags('Public API')
@Controller('/public/v1/weekly-reviews')
export class PublicWeeklyReviewsController {
  constructor(private _growthDeskService: GrowthDeskService) {}

  @Put('/:weekStart')
  putWeeklyReview(
    @GetOrgFromRequest() org: Organization,
    @Param('weekStart') weekStart: string,
    @Body() body: Record<string, unknown>
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.putWeeklyReview(org.id, weekStart, body);
  }

  @Get('/:weekStart')
  getWeeklyReview(
    @GetOrgFromRequest() org: Organization,
    @Param('weekStart') weekStart: string,
    @Query() query: GetWeeklyReviewDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.getWeeklyReview(org.id, weekStart, query);
  }
}
