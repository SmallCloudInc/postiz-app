import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { CheckPolicies } from '@gitroom/backend/services/auth/permissions/permissions.ability';
import {
  AuthorizationActions,
  Sections,
} from '@gitroom/backend/services/auth/permissions/permission.exception.class';
import { DeskRepliesService } from '@gitroom/nestjs-libraries/database/prisma/desk-replies/desk-replies.service';
import {
  DecideDeskReplyDto,
  GetDeskRepliesDto,
  SendDeskReplyDto,
} from '@gitroom/nestjs-libraries/dtos/desk-replies/desk.replies.dto';

// The desk's Replies page (SMA-84), for the signed-in user only: the API key
// can't send, schedule or cancel a reply.
@ApiTags('Replies')
@Controller('/replies')
export class DeskRepliesController {
  constructor(private _deskRepliesService: DeskRepliesService) {}

  @Get('/')
  getReplies(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetDeskRepliesDto
  ) {
    return this._deskRepliesService.getReplies(org.id, query);
  }

  // the post he would answer, read from its platform (cached)
  @Get('/:id/post')
  getPost(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._deskRepliesService.getPost(org.id, id);
  }

  // dismissed, or open again; never while its reply is queued or sent
  @Patch('/:id')
  decide(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: DecideDeskReplyDto
  ) {
    return this._deskRepliesService.decide(org.id, id, body);
  }

  // his text, now or later, after the confirm step (a dry run)
  @Post('/:id/send')
  @CheckPolicies([AuthorizationActions.Create, Sections.POSTS_PER_MONTH])
  send(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: SendDeskReplyDto
  ) {
    return this._deskRepliesService.send(org.id, id, body);
  }

  // a scheduled reply is taken back, the thread is open again
  @Post('/:id/cancel')
  cancel(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._deskRepliesService.cancel(org.id, id);
  }
}
