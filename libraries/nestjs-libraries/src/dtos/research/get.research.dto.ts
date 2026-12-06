import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import {
  RESEARCH_KINDS,
  RESEARCH_STATUSES,
  ResearchKind,
  ResearchStatus,
} from '@gitroom/nestjs-libraries/dtos/research/research.item.dto';

export class GetResearchDto {
  // one ET day, YYYY-MM-DD; every day, newest first, without it
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;

  @IsOptional()
  @IsIn(RESEARCH_KINDS)
  kind?: ResearchKind;

  @IsOptional()
  @IsIn(RESEARCH_STATUSES)
  status?: ResearchStatus;

  @IsOptional()
  @IsString()
  integrationId?: string;

  // nextCursor of the previous page
  @IsOptional()
  @IsString()
  cursor?: string;
}
