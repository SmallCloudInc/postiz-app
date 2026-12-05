import { IsDefined, IsOptional, IsString } from 'class-validator';

export class MoveReviewSlotDto {
  // the new slot, ISO 8601; one without an offset is read in `timezone`
  @IsDefined()
  @IsString()
  slot: string;

  // IANA name, America/New_York by default; the slot must stay on the same
  // day in it
  @IsOptional()
  @IsString()
  timezone?: string;
}
