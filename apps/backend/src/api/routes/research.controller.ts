import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GrowthDeskService } from '@gitroom/nestjs-libraries/database/prisma/growth-desk/growth-desk.service';
import { DecideResearchDto } from '@gitroom/nestjs-libraries/dtos/research/decide.research.dto';
import { GetResearchDto } from '@gitroom/nestjs-libraries/dtos/research/get.research.dto';

// Research items for the signed-in user (the Research and Replies pages):
// read them and decide. The API key routes are in PublicResearchController.
@ApiTags('Research')
@Controller('/research')
export class ResearchController {
  constructor(private _growthDeskService: GrowthDeskService) {}

  @Get('/')
  getResearch(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetResearchDto
  ) {
    return this._growthDeskService.getResearch(org.id, query);
  }

  @Get('/:id')
  getResearchItem(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._growthDeskService.getResearchItem(org.id, id);
  }

  // used (with the post it became), dismissed, or back to new
  @Patch('/:id')
  decideResearch(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: DecideResearchDto
  ) {
    return this._growthDeskService.updateResearch(
      org.id,
      id,
      {
        status: body.status,
        ...(body.usedPostId !== undefined
          ? { usedPostId: body.usedPostId }
          : {}),
      },
      'session'
    );
  }
}
