import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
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
import { ComposeService } from '@gitroom/nestjs-libraries/database/prisma/compose/compose.service';
import { ComposeDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.dto';
import { ComposeSlotDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.slot.dto';
import { ComposeReorderDto } from '@gitroom/nestjs-libraries/dtos/compose/compose.reorder.dto';
import { GetComposeSlotsDto } from '@gitroom/nestjs-libraries/dtos/compose/get.compose.slots.dto';

// The desk's Write and Queue pages (SMA-79), for the signed-in user: posts on
// the growth desk's channel, saved, published now or queued in its slots.
@ApiTags('Compose')
@Controller('/compose')
export class ComposeController {
  constructor(private _composeService: ComposeService) {}

  // the desk's channel, for the rail's account row
  @Get('/channel')
  getChannel(@GetOrgFromRequest() org: Organization) {
    return this._composeService.getChannel(org.id);
  }

  @Get('/slots')
  getSlots(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetComposeSlotsDto
  ) {
    return this._composeService.getSlots(org.id, query);
  }

  @Get('/drafts')
  getDrafts(@GetOrgFromRequest() org: Organization) {
    return this._composeService.getDrafts(org.id);
  }

  @Get('/queue')
  getQueue(@GetOrgFromRequest() org: Organization) {
    return this._composeService.getQueue(org.id);
  }

  // posts in their hold, being sent, just posted or failed
  @Get('/publishing')
  getPublishing(@GetOrgFromRequest() org: Organization) {
    return this._composeService.getPublishing(org.id);
  }

  // a new post, or the one in postId; mode draft, now, next or slot
  @Post('/')
  @CheckPolicies([AuthorizationActions.Create, Sections.POSTS_PER_MONTH])
  compose(@GetOrgFromRequest() org: Organization, @Body() body: ComposeDto) {
    return this._composeService.compose(org.id, body);
  }

  @Post('/queue/reorder')
  reorder(
    @GetOrgFromRequest() org: Organization,
    @Body() body: ComposeReorderDto
  ) {
    return this._composeService.reorder(org.id, body);
  }

  // { slot } or { position: next | top }
  @Put('/:postId/slot')
  moveSlot(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: ComposeSlotDto
  ) {
    return this._composeService.moveSlot(org.id, postId, body);
  }

  @Post('/:postId/unschedule')
  unschedule(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._composeService.unschedule(org.id, postId);
  }

  // Publish's Undo, while the post is in its hold; a 409 after that
  @Post('/:postId/undo')
  undoPublish(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._composeService.undoPublish(org.id, postId);
  }

  // drafts only
  @Delete('/:postId')
  deleteDraft(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._composeService.deleteDraft(org.id, postId);
  }
}
