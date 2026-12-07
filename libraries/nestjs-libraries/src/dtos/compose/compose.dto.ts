import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MediaDto } from '@gitroom/nestjs-libraries/dtos/media/media.dto';

export const COMPOSE_MODES = ['draft', 'now', 'next', 'slot', 'at'] as const;
export type ComposeMode = (typeof COMPOSE_MODES)[number];

// one post of a thread: his text as plain text, and its media
export class ComposePartDto {
  @IsString()
  @MaxLength(25000)
  text: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @Type(() => MediaDto)
  @ValidateNested({ each: true })
  media?: MediaDto[];
}

export class ComposeDto {
  // an existing desk post to update; a new post without it
  @IsOptional()
  @IsString()
  postId?: string;

  // the thread, first post first
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @Type(() => ComposePartDto)
  @ValidateNested({ each: true })
  parts: ComposePartDto[];

  // the post this one quotes, e.g. https://x.com/someone/status/123
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  quoteUrl?: string;

  // draft: saved, not queued (a queued post is taken out of the queue);
  // now: published now, after a 10 second hold for Undo; next: the next free slot (a queued post keeps its
  // own); slot: the slot in `slot`; at: the exact time in `publishAt`
  @IsIn(COMPOSE_MODES)
  mode: ComposeMode;

  // a slot as GET /compose/slots returns it (UTC, ISO 8601), with mode slot
  @ValidateIf((o) => o.mode === 'slot')
  @IsDateString()
  slot?: string;

  // a time he typed (UTC, ISO 8601), with mode at: published at that time
  // exactly, with no jitter
  @ValidateIf((o) => o.mode === 'at')
  @IsDateString()
  publishAt?: string;

  // the idea's variation this post was started from (/write?variation=)
  @IsOptional()
  @IsString()
  variationId?: string;

  // the channel's provider settings (for X, e.g. who_can_reply_post), merged
  // over the ones the post already has
  @IsOptional()
  @IsObject()
  settings?: Record<string, any>;
}
