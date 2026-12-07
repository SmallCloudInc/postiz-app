import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

// what a text given with a generation is
export const DESK_IMAGE_SOURCES = [
  'post',
  'thread',
  'quote',
  'idea',
  'note',
] as const;
export type DeskImageSource = (typeof DESK_IMAGE_SOURCES)[number];

export class DeskImageContextDto {
  @IsIn(DESK_IMAGE_SOURCES)
  kind: DeskImageSource;

  @IsString()
  @Matches(/\S/, { message: 'text must not be empty' })
  @MaxLength(30000)
  text: string;
}

export class GenerateDeskImagesDto {
  // what the images are for
  @IsArray()
  @ArrayMaxSize(300)
  @Type(() => DeskImageContextDto)
  @ValidateNested({ each: true })
  context: DeskImageContextDto[];

  // his own direction, added to the context
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  prompt?: string;
}
