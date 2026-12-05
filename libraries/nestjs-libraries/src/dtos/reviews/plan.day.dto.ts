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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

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

  // provider settings for the post, as in POST /public/v1/posts
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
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
