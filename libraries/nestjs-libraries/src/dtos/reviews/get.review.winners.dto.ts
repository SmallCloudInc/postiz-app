import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class GetReviewWinnersDto {
  // the last day of the period in `timezone`, today by default
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  // IANA name, America/New_York by default
  @IsOptional()
  @IsString()
  timezone?: string;

  // how many days the period has, ending with `date`; 7 by default
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  days?: number;
}
