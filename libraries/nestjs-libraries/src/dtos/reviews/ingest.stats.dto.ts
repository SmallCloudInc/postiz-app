import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsDefined,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Type } from 'class-transformer';

@ValidatorConstraint({ name: 'publicMetrics', async: false })
export class PublicMetrics implements ValidatorConstraintInterface {
  validate(value: Record<string, unknown>) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const entries = Object.entries(value);
    return (
      entries.length > 0 &&
      entries.length <= 20 &&
      entries.every(
        ([key, metric]) =>
          key.length <= 64 &&
          typeof metric === 'number' &&
          Number.isFinite(metric) &&
          metric >= 0
      )
    );
  }

  defaultMessage() {
    return 'metrics must be an object of 1 to 20 numbers, 0 or more, e.g. { "impressions": 1200, "likes": 40 }';
  }
}

// One snapshot of a post's metrics, read by the caller (Postiz never calls a
// provider's API for them). Only the names in ReviewsService STATS_METRICS
// are stored: impressions, likes, replies, reposts, quotes, bookmarks,
// profile_clicks and verifiedImpressions; any other name, an alias such as
// impression_count included, refuses the request with a 422.
// verifiedImpressions is X's verified Home Timeline figure from the creator
// dashboard, never the public impressions. Send it in the same snapshot as
// the public metrics (or re-send them with it): the post's latestStats is
// its newest snapshot as sent, so a snapshot with verifiedImpressions alone
// leaves the public numbers out of latestStats.
export class IngestStatsItemDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  postId: string;

  @IsDefined()
  @IsObject()
  @Validate(PublicMetrics)
  metrics: Record<string, number>;

  // when the metrics were read, now by default
  @IsOptional()
  @IsDateString()
  capturedAt?: string;
}

export class IngestStatsDto {
  @IsDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @Type(() => IngestStatsItemDto)
  @ValidateNested({ each: true })
  stats: IngestStatsItemDto[];
}
