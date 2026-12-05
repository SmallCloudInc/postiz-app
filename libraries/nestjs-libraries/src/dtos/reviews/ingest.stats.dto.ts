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
          Number.isFinite(metric)
      )
    );
  }

  defaultMessage() {
    return 'metrics must be an object of 1 to 20 numbers, e.g. { "impressions": 1200, "likes": 40 }';
  }
}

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
