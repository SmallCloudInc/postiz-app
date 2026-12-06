import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { GetReviewDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.review.dto';
import { GetReviewWinnersDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.review.winners.dto';
import { SelectVariantDto } from '@gitroom/nestjs-libraries/dtos/reviews/select.variant.dto';
import { ApproveDayDto } from '@gitroom/nestjs-libraries/dtos/reviews/approve.day.dto';
import { MoveReviewSlotDto } from '@gitroom/nestjs-libraries/dtos/reviews/move.review.slot.dto';
import {
  SaveReplyTextDto,
  SendReplyDto,
} from '@gitroom/nestjs-libraries/dtos/reviews/plan.replies.dto';

// Review board routes for the signed-in user (the /review page). The API key
// routes are in PublicReviewsController.
@ApiTags('Reviews')
@Controller('/reviews')
export class ReviewsController {
  constructor(private _reviewsService: ReviewsService) {}

  @Get('/')
  getReview(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetReviewDto
  ) {
    return this._reviewsService.getReview(org.id, query);
  }

  // the period's posts ranked by their ingested public stats
  @Get('/winners')
  getWinners(
    @GetOrgFromRequest() org: Organization,
    @Query() query: GetReviewWinnersDto
  ) {
    return this._reviewsService.getWinners(org.id, query);
  }

  // published cards whose stats never came, for the Stats overdue banner
  @Get('/stats-overdue')
  getStatsOverdue(@GetOrgFromRequest() org: Organization) {
    return this._reviewsService.getStatsOverdue(org.id);
  }

  @Put('/:postId/variant')
  selectVariant(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: SelectVariantDto
  ) {
    return this._reviewsService.selectVariant(org.id, postId, body);
  }

  // after the post editor saved the card's post
  @Post('/:postId/editor-save')
  recordEditorSave(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._reviewsService.recordEditorSave(org.id, postId);
  }

  // the inline editor of a reply card: saves the draft, never schedules it
  @Put('/:postId/reply-text')
  saveReplyText(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: SaveReplyTextDto
  ) {
    return this._reviewsService.saveReplyText(org.id, postId, body);
  }

  // Send on a reply card: publishes it now as a reply, after the confirm
  // step (a dry run). Only here, never on the API key routes.
  @Post('/:postId/send')
  sendReply(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: SendReplyDto
  ) {
    return this._reviewsService.sendReply(org.id, postId, body);
  }

  // a reply card leaves the board; only here, never on the API key routes
  @Post('/:postId/dismiss')
  dismissReply(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string
  ) {
    return this._reviewsService.dismissReply(org.id, postId);
  }

  // The human go for a day: schedules its cards at their planned slots. Only
  // here, never on the API key routes.
  @Post('/approve-day')
  approveDay(
    @GetOrgFromRequest() org: Organization,
    @Body() body: ApproveDayDto
  ) {
    return this._reviewsService.approveDay(org.id, body);
  }

  @Put('/:postId/slot')
  moveSlot(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: MoveReviewSlotDto
  ) {
    return this._reviewsService.moveSlot(org.id, postId, body);
  }
}
