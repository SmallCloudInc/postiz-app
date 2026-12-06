import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { GetResearchDto } from '@gitroom/nestjs-libraries/dtos/research/get.research.dto';

// Research items of the growth desk for the API key (Social): push, read,
// change and delete. The bodies of POST and PATCH are checked by the service
// against ResearchPostItemDto or ResearchReplyItemDto (by kind), so every
// problem of every item comes back in one 422.
@ApiTags('Public API')
@Controller('/public/v1/research')
export class PublicResearchController {
  constructor(private _growthDeskService: GrowthDeskService) {}

  @Post()
  pushResearch(
    @GetOrgFromRequest() org: Organization,
    @Body() body: unknown[]
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.pushResearch(org.id, body);
  }

  @Get()
  getResearch(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetResearchDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.getResearch(org.id, query);
  }

  @Get('/:id')
  getResearchItem(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.getResearchItem(org.id, id);
  }

  @Patch('/:id')
  updateResearch(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.updateResearch(org.id, id, body, 'api');
  }

  // only while the item is new
  @Delete('/:id')
  deleteResearch(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._growthDeskService.deleteResearch(org.id, id);
  }
}
