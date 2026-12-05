import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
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
  // set to re-plan a post planned before; its id is kept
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

  @IsDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @Type(() => PlanDayPostDto)
  @ValidateNested({ each: true })
  posts: PlanDayPostDto[];
}
