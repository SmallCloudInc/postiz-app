import { IsOptional, IsString } from 'class-validator';

export class GetWeeklyReviewDto {
  @IsOptional()
  @IsString()
  integrationId?: string;
}
