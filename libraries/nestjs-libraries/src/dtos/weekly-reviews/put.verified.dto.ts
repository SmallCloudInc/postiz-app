import { IsInt, IsISO8601, IsOptional, Min } from 'class-validator';

// the verified box on the Weekly page (session only): X's verified figures
// from the creator dashboard, entered by hand. A figure left out is kept,
// null clears it.
export class PutVerifiedDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  verifiedImpressions?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  verifiedFollowers?: number | null;

  // when the figures were read; now by default
  @IsOptional()
  @IsISO8601({ strict: true })
  verifiedAsOf?: string;
}
