import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MediaDto } from '@gitroom/nestjs-libraries/dtos/media/media.dto';

// the Ideas board's columns, left to right
export const IDEA_STATUSES = [
  'unassigned',
  'todo',
  'in_progress',
  'done',
] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

// what a variations request asks for, by template: what comes back, how many
// of them, and how many posts each one has. A series is one story, each
// variation being a day of it.
export const IDEA_TEMPLATES = {
  build_log: { output: 'single', count: [1, 4], parts: [1, 1] },
  numbered_setup: { output: 'single', count: [1, 4], parts: [1, 1] },
  before_after: { output: 'single', count: [1, 4], parts: [1, 1] },
  hot_take: { output: 'single', count: [1, 4], parts: [1, 1] },
  lessons_list: { output: 'single', count: [1, 4], parts: [1, 1] },
  hook_article: { output: 'single', count: [1, 4], parts: [1, 1] },
  series: { output: 'series', count: [3, 5], parts: [1, 1] },
  thread: { output: 'thread', count: [1, 3], parts: [3, 6] },
} as const;
export type IdeaTemplate = keyof typeof IDEA_TEMPLATES;
export const IDEA_TEMPLATE_NAMES = Object.keys(
  IDEA_TEMPLATES
) as IdeaTemplate[];

// New idea is one text box: the first line is the title
export class CreateIdeaDto {
  @IsString()
  @Matches(/\S/, { message: 'Write something first' })
  @MaxLength(20000)
  text: string;

  @IsOptional()
  @IsIn(IDEA_STATUSES)
  status?: IdeaStatus;
}

// a field left out is kept; null is refused
export class UpdateIdeaDto {
  @ValidateIf((o) => o.title !== undefined)
  @IsString()
  @Matches(/\S/, { message: 'An idea needs a title' })
  @MaxLength(300)
  title?: string;

  @ValidateIf((o) => o.body !== undefined)
  @IsString()
  @MaxLength(20000)
  body?: string;

  @ValidateIf((o) => o.labels !== undefined)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(/\S/, { each: true, message: 'A label needs a name' })
  @MaxLength(40, { each: true })
  labels?: string[];

  // up to the 4 images a post can have
  @ValidateIf((o) => o.media !== undefined)
  @IsArray()
  @ArrayMaxSize(4)
  @Type(() => MediaDto)
  @ValidateNested({ each: true })
  media?: MediaDto[];
}

export class MoveIdeaDto {
  @IsDefined()
  @IsIn(IDEA_STATUSES)
  status: IdeaStatus;

  // the idea it goes above; the end of the column without it
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  beforeId?: string;
}

export class CreateIdeaNoteDto {
  @IsString()
  @Matches(/\S/, { message: 'Write something first' })
  @MaxLength(1000)
  text: string;
}

export class UpdateIdeaNoteDto {
  @IsDefined()
  @IsBoolean()
  included: boolean;
}

// Remove all: the run whose notes go
export class DeleteIdeaNotesDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;
}

export class RequestIdeaNotesDto {
  // what to look for; empty uses the idea's text alone
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  guidance?: string;
}

export class RequestIdeaVariationsDto {
  @IsDefined()
  @IsIn(IDEA_TEMPLATE_NAMES)
  template: IdeaTemplate;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  direction?: string;
}

// The API key's side (Social): read ideas, answer an open request

export class GetIdeasDto {
  // only ideas waiting for this
  @IsOptional()
  @IsIn(['notes', 'variations'])
  open?: 'notes' | 'variations';
}

export class PushIdeaNoteDto {
  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(1000)
  text: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  kind?: string;

  @IsString()
  @Matches(/\S/, { message: 'sourceLabel must not be empty' })
  @MaxLength(100)
  sourceLabel: string;

  @IsOptional()
  @Matches(/^https?:\/\/\S+$/, { message: 'sourceUrl must be a URL' })
  @MaxLength(2000)
  sourceUrl?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'asOf must be YYYY-MM-DD' })
  @IsDateString({ strict: true }, { message: 'asOf must be a real date' })
  asOf?: string;
}

export class PushIdeaNotesDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  // may be empty, with a message
  @IsArray()
  @ArrayMaxSize(12)
  @Type(() => PushIdeaNoteDto)
  @ValidateNested({ each: true })
  notes: PushIdeaNoteDto[];

  // shown on the idea: why there are no notes
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}

export class PushIdeaVariationDto {
  @IsString()
  @Matches(/\S/, { message: 'angle must not be empty' })
  @MaxLength(80)
  angle: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @Matches(/\S/, { each: true, message: 'a post must not be empty' })
  @MaxLength(25000, { each: true })
  parts: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  outline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  caution?: string;
}

export class PushIdeaVariationsDto {
  @IsString()
  @IsNotEmpty()
  requestId: string;

  // may be empty, with a message
  @IsArray()
  @ArrayMaxSize(5)
  @Type(() => PushIdeaVariationDto)
  @ValidateNested({ each: true })
  variations: PushIdeaVariationDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;
}
