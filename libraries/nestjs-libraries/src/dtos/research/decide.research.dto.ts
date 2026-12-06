import {
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  RESEARCH_STATUSES,
  ResearchStatus,
} from '@gitroom/nestjs-libraries/dtos/research/research.item.dto';

// his decision on the Research and Replies pages (session only)
export class DecideResearchDto {
  @IsDefined()
  @IsIn(RESEARCH_STATUSES)
  status: ResearchStatus;

  // the post it became, with status used
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  usedPostId?: string;
}
