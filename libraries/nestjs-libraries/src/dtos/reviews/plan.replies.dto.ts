import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// One reply suggestion: a draft reply to someone else's post, with what the
// board shows next to it. Everything but the draft text is stored on the
// card (PostReview.card, kind "reply"); nothing in Postiz acts on it.
export class PlanReplyDto {
  // set to re-plan a reply card planned before; its id is kept. Without it a
  // new card is created.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  postId?: string;

  // the channel the reply would go out on
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  integrationId: string;

  // the draft reply, links allowed
  @IsDefined()
  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(25000)
  text: string;

  // the post replied to: its id on the provider and its URL
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  targetPostId: string;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  targetUrl: string;

  // the full text of the post replied to (on X, the note_tweet text when it
  // is long)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(25000)
  targetText: string;

  // its author, without the @
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  authorHandle: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  authorFollowers?: number;

  // one line on why this post is worth a reply
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  whyReply: string;
}

// his edit of a reply card's draft, from the inline editor on the board
export class SaveReplyTextDto {
  @IsDefined()
  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(25000)
  text: string;
}

export class PlanRepliesDto {
  // the board's day, YYYY-MM-DD in ET (America/Toronto)
  @IsDefined()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Type(() => PlanReplyDto)
  @ValidateNested({ each: true })
  replies?: PlanReplyDto[];

  // ids of planned reply cards to remove: the draft is deleted and its card
  // goes with it. Any other card refuses the request.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  remove?: string[];
}

// Send on a reply card (session only): publishes its draft now as a reply
export class SendReplyDto {
  // checks the card and the post it answers and says what would be sent,
  // without sending, for the confirm step
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
