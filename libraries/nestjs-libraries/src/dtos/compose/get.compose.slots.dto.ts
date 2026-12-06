import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class GetComposeSlotsDto {
  // ET days from today on, today included: 7 (today plus 6 days) by default,
  // up to 28 for the Queue's week grid (SMA-83)
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(28)
  days?: number;
}
