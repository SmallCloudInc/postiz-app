import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// The kind of post a card is, so edits can be grouped by format later. A
// closed set: plan-day refuses any other value. To add one, add it here; the
// card column stores it as text, so existing cards need no migration.
export const REVIEW_CARD_FORMATS = [
  'build_log',
  'how_to',
  'wins_list',
  'other',
] as const;

export type ReviewCardFormat = (typeof REVIEW_CARD_FORMATS)[number];

export class PlanDayVariantsDto {
  @IsDefined()
  @IsString()
  @MinLength(1)
  A: string;

  @IsOptional()
  @IsString()
  B?: string;

  @IsOptional()
  @IsString()
  C?: string;
}

export class PlanDayPostDto {
  // set to re-plan a post planned before; its id is kept. Without it a new
  // card is created, and a card already planned in the same slot on the same
  // channel refuses the request instead of being duplicated.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  postId?: string;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  integrationId: string;

  // ISO 8601. With an offset or Z it is taken as is, without one it is read
  // in the request's timezone. Stored in UTC.
  @IsDefined()
  @IsString()
  slot: string;

  @IsDefined()
  @Type(() => PlanDayVariantsDto)
  @ValidateNested()
  variants: PlanDayVariantsDto;

  @IsOptional()
  @IsIn(['A', 'B', 'C'])
  selectedVariant?: 'A' | 'B' | 'C';

  // provider settings for the post, as in POST /public/v1/posts. Stored on
  // the post as they are and echoed by GET /public/v1/reviews.
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  // Stored on the card, replaced by each plan of the post: a field left out
  // is cleared. Nothing in Postiz reads them, they are for Social.
  @IsOptional()
  @IsIn(REVIEW_CARD_FORMATS)
  format?: ReviewCardFormat;

  // freeform, e.g. why this post or what to watch when reviewing it
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;

  // freeform, where the post comes from, e.g. a commit, an issue or a URL
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  source?: string;
}

export class PlanDayDto {
  // IANA name used for slots without an offset, America/New_York by default
  @IsOptional()
  @IsString()
  timezone?: string;

  // Can be empty, or left out, when the request only removes cards or
  // replaces a day with fewer cards.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Type(() => PlanDayPostDto)
  @ValidateNested({ each: true })
  posts?: PlanDayPostDto[];

  // Replace the day: a date (YYYY-MM-DD) in `timezone`. Every post in the
  // request must be on that day; the day's planned draft cards that are not
  // in the request are removed. Cards that are approved, edited, flagged,
  // revising or scheduled are never removed, they are listed as skipped.
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  replaceDay?: string;

  // ids of planned draft cards to remove: the draft is deleted and its card
  // goes with it. A card that is not planned, or a post that is not a draft,
  // refuses the request.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  remove?: string[];
}
