import { IsInt, IsISO8601, IsOptional, Min } from 'class-validator';

// the verified box on the Weekly page (session only): X's verified figures
// from the creator dashboard, entered by hand
export class PutVerifiedDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  verifiedImpressions?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  verifiedFollowers?: number;

  // when the figures were read; now by default
  @IsOptional()
  @IsISO8601({ strict: true })
  verifiedAsOf?: string;
}
