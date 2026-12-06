import {
  IsDefined,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

// Social's push of a week's review (API key): the payload only. The
// verified* fields are the Weekly page's, the API can't set them.
export class PutWeeklyReviewDto {
  @IsDefined()
  @IsObject()
  payload: Record<string, unknown>;

  // the growth desk's channel; it is the only one accepted
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  integrationId?: string;
}
