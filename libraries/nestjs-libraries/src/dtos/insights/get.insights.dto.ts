import { IsString } from 'class-validator';

export class GetInsightsDto {
  // the first and last ET board days, YYYY-MM-DD, at most 62 days; checked by
  // ReviewsService.getReviewsRange, so a bad range is the same 422 as there
  @IsString()
  from: string;

  @IsString()
  to: string;
}
