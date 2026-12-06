import {
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

// Research items of the growth desk (SmallCloud): post and reply ideas
// Social researched for an ET day. They are pointers (ids, URLs, numbers and
// one-line reasons), never the text of a post or of a draft.
export const RESEARCH_KINDS = ['post', 'reply'] as const;
export type ResearchKind = (typeof RESEARCH_KINDS)[number];

// new: on the desk; used: it became a post (usedPostId); dismissed: he set it
// aside. Only a new item can be re-pushed, changed or deleted by the API.
export const RESEARCH_STATUSES = ['new', 'used', 'dismissed'] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];

// fields that would carry the text of a post, a reply or a draft; refused
// with their own message, research never stores them
export const RESEARCH_TEXT_FIELDS = [
  'text',
  'content',
  'body',
  'draft',
  'postText',
  'sourceText',
  'targetText',
  'threadText',
  'replyText',
  'hook',
  'variants',
];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// an X handle without the @
const HANDLE = /^[A-Za-z0-9_]{1,50}$/;
// a post id on the provider, e.g. X's numeric id
const PROVIDER_ID = /^[A-Za-z0-9_-]{1,100}$/;

// what every item has: what it is, the ET day it is for, and the channel
class ResearchItemBaseDto {
  @IsDefined()
  @IsIn(RESEARCH_KINDS)
  kind: ResearchKind;

  // the ET day, YYYY-MM-DD
  @IsDefined()
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date: string;

  // the growth desk's channel; it is the only one accepted
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  integrationId?: string;
}

// a post worth writing about, from someone else's post that did well
export class ResearchPostItemDto extends ResearchItemBaseDto {
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  topic: string;

  @IsDefined()
  @IsString()
  @Matches(/^https?:\/\/\S+$/, { message: 'sourceUrl must be a URL' })
  @MaxLength(2000)
  sourceUrl: string;

  @IsDefined()
  @Matches(PROVIDER_ID, { message: 'sourcePostId must be a post id' })
  sourcePostId: string;

  @IsDefined()
  @Matches(HANDLE, { message: 'authorHandle must be a handle without the @' })
  authorHandle: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  authorFollowers?: number;

  // the source post's public metrics, name to count (checked by the service)
  @IsOptional()
  @IsObject()
  metrics?: Record<string, number>;

  // how many times the author's median it did
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1000000)
  medianMultiple?: number;

  // the shape of the source post, e.g. "numbered list"
  @IsOptional()
  @IsString()
  @MaxLength(100)
  formatShape?: string;

  // one line on why it fits
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  whyFits: string;

  // what of his own work it could use: a commit, an issue, a URL, a note
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  material?: string;

  // e.g. build_log, how_to
  @IsOptional()
  @Matches(/^[a-z0-9_]{1,50}$/, {
    message: 'suggestedType must be a lowercase name like build_log',
  })
  suggestedType?: string;

  // ISO 8601 date and time, as a plan-day slot
  @IsOptional()
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?([zZ]|[+-]\d{2}:\d{2})?$/,
    {
      message: 'suggestedSlot must be an ISO 8601 date and time',
    }
  )
  suggestedSlot?: string;
}

// a thread worth replying to, and the angle of the reply (not its text)
export class ResearchReplyItemDto extends ResearchItemBaseDto {
  @IsDefined()
  @IsString()
  @Matches(/^https?:\/\/\S+$/, { message: 'threadUrl must be a URL' })
  @MaxLength(2000)
  threadUrl: string;

  @IsDefined()
  @Matches(PROVIDER_ID, { message: 'targetPostId must be a post id' })
  targetPostId: string;

  @IsDefined()
  @Matches(HANDLE, { message: 'authorHandle must be a handle without the @' })
  authorHandle: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  authorFollowers?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  replyCount?: number;

  // the target post's age when it was found
  @IsOptional()
  @IsInt()
  @Min(0)
  ageMinutes?: number;

  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  whyFits: string;

  // the angle of a reply, in a line; never the reply itself
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  pointer: string;
}

export const RESEARCH_ITEM_DTOS = {
  post: ResearchPostItemDto,
  reply: ResearchReplyItemDto,
};
