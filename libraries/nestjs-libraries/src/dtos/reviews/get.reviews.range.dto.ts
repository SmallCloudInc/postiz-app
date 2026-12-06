import { IsIn, IsOptional, IsString } from 'class-validator';

export const REVIEW_RANGE_KINDS = ['post', 'reply', 'all'] as const;

export type ReviewRangeKind = (typeof REVIEW_RANGE_KINDS)[number];

export class GetReviewsRangeDto {
  // the first and last ET board days of the range, YYYY-MM-DD; checked by
  // the service, so a bad date is a 422 like a range that is too long
  @IsString()
  from: string;

  @IsString()
  to: string;

  // post or reply cards only, both by default
  @IsOptional()
  @IsIn(REVIEW_RANGE_KINDS)
  kind?: ReviewRangeKind;

  // nextCursor of the previous page
  @IsOptional()
  @IsString()
  cursor?: string;
}
