import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { IdeasService } from '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.service';
import {
  GetIdeasDto,
  PushIdeaNotesDto,
  PushIdeaVariationsDto,
} from '@gitroom/nestjs-libraries/dtos/ideas/ideas.dto';

// Ideas for the API key (Social): read them, and answer the request he made
// on one. Nothing here changes an idea or creates a post.
@ApiTags('Public API')
@Controller('/public/v1/ideas')
export class PublicIdeasController {
  constructor(private _ideasService: IdeasService) {}

  @Get()
  getIdeas(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetIdeasDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._ideasService.getIdeas(org.id, query);
  }

  @Get('/:id')
  getIdea(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    Sentry.metrics.count('public_api-request', 1);
    return this._ideasService.getIdea(org.id, id);
  }

  @Post('/:id/notes')
  pushNotes(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: PushIdeaNotesDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._ideasService.pushNotes(org.id, id, body);
  }

  @Post('/:id/variations')
  pushVariations(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: PushIdeaVariationsDto
  ) {
    Sentry.metrics.count('public_api-request', 1);
    return this._ideasService.pushVariations(org.id, id, body);
  }
}
