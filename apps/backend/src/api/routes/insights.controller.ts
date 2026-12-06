import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { InsightsService } from '@gitroom/nestjs-libraries/database/prisma/insights/insights.service';
import { GetInsightsDto } from '@gitroom/nestjs-libraries/dtos/insights/get.insights.dto';

// The desk's Insights page (SMA-89), for the signed-in user: ingested stats
// only, nothing here calls X.
@ApiTags('Insights')
@Controller('/insights')
export class InsightsController {
  constructor(private _insightsService: InsightsService) {}

  @Get('/')
  getInsights(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetInsightsDto
  ) {
    return this._insightsService.getInsights(org.id, query);
  }
}
