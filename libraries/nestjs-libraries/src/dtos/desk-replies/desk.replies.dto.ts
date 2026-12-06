import {
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class GetDeskRepliesDto {
  // one ET day, YYYY-MM-DD; today without it
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date?: string;
}

export class SendDeskReplyDto {
  // his reply, as plain text
  @IsDefined()
  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(25000)
  text: string;

  // now, or later: the next slot's time with jitter
  @IsIn(['now', 'later'])
  mode: 'now' | 'later';

  // with mode later, the slot he confirmed (UTC, ISO 8601), as the dry run
  // gave it; refused once it is no longer the next one
  @IsOptional()
  @IsDateString()
  slot?: string;

  // makes the checks and sends nothing, for the confirm step
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class DecideDeskReplyDto {
  // dismissed, or open again
  @IsIn(['new', 'dismissed'])
  status: 'new' | 'dismissed';
}
