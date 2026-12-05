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

// still being planned on the review board: while the post is a draft it stays
// off the calendar until it is approved or scheduled
export const PLANNING_REVIEW_STATUSES: ReviewStatus[] = [
  'planned',
  'edited',
  'flagged',
  'revising',
];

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
