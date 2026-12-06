import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { PutVerifiedDto } from '@gitroom/nestjs-libraries/dtos/weekly-reviews/put.verified.dto';

// Weekly reviews for the signed-in user (the Weekly page): read the week and
// enter the verified figures. The API key routes are in
// PublicWeeklyReviewsController.
@ApiTags('Weekly reviews')
@Controller('/weekly-reviews')
export class WeeklyReviewsController {
  constructor(private _growthDeskService: GrowthDeskService) {}

  // the newest week with a review, and every verified snapshot
  @Get('/')
  getWeeklyOverview(@GetOrgFromRequest() org: Organization) {
    return this._growthDeskService.getWeeklyOverview(org.id);
  }

  @Get('/:weekStart')
  getWeeklyReview(
    @GetOrgFromRequest() org: Organization,
    @Param('weekStart') weekStart: string
  ) {
    return this._growthDeskService.getWeeklyReview(org.id, weekStart, {});
  }

  // the verified box: writes the verified* fields only
  @Put('/:weekStart/verified')
  putVerified(
    @GetOrgFromRequest() org: Organization,
    @Param('weekStart') weekStart: string,
    @Body() body: PutVerifiedDto
  ) {
    return this._growthDeskService.putWeeklyVerified(org.id, weekStart, body);
  }
}
