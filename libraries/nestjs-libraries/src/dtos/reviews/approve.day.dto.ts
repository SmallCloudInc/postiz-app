import {
  IsBoolean,
  IsDefined,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class ApproveDayDto {
  // the board's day in `timezone`
  @IsDefined()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  // IANA name, America/New_York by default
  @IsOptional()
  @IsString()
  timezone?: string;

  // checks every card and says what would happen, without scheduling any
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
