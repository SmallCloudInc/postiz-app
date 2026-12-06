import { IsDateString, IsIn, IsOptional } from 'class-validator';

// one of the two: an exact slot, or a place in the queue
export class ComposeSlotDto {
  // a slot as GET /compose/slots returns it (UTC, ISO 8601)
  @IsOptional()
  @IsDateString()
  slot?: string;

  // next: the next free slot; top: the earliest queued slot, the posts
  // before it move back one slot each
  @IsOptional()
  @IsIn(['next', 'top'])
  position?: 'next' | 'top';
}
