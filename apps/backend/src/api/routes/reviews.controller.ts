import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { ReviewsService } from '@gitroom/nestjs-libraries/database/prisma/reviews/reviews.service';
import { GetReviewDto } from '@gitroom/nestjs-libraries/dtos/reviews/get.review.dto';
import { SelectVariantDto } from '@gitroom/nestjs-libraries/dtos/reviews/select.variant.dto';
import { EditReviewTextDto } from '@gitroom/nestjs-libraries/dtos/reviews/edit.review.text.dto';
import { MoveReviewSlotDto } from '@gitroom/nestjs-libraries/dtos/reviews/move.review.slot.dto';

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

  @Put('/:postId/variant')
  selectVariant(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: SelectVariantDto
  ) {
    return this._reviewsService.selectVariant(org.id, postId, body);
  }

  @Put('/:postId/text')
  editText(
    @GetOrgFromRequest() org: Organization,
    @Param('postId') postId: string,
    @Body() body: EditReviewTextDto
  ) {
    return this._reviewsService.editText(org.id, postId, body);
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
