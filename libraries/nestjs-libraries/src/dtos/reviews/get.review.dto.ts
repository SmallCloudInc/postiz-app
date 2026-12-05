import { IsIn, IsOptional, IsString, Matches } from 'class-validator';

export const REVIEW_STATUSES = [
  'planned',
  'approved',
  'edited',
  'flagged',
  'scheduled',
  'revising',
] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export class GetReviewDto {
  // the day in `timezone`, today by default
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  // IANA name, America/New_York by default
  @IsOptional()
  @IsString()
  timezone?: string;

  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  status?: ReviewStatus;
}
