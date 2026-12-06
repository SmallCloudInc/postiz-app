import { IsIn, IsOptional, IsNumber, IsString, Min } from 'class-validator';
import { Transform } from 'class-transformer';

export class GetMediaDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Transform(({ value }) => parseInt(value, 10))
  page?: number = 1;

  @IsOptional()
  @IsString()
  search?: string;
}

// The session media library's query (classic /media and the desk /library
// page), with the desk's optional filters. `kind` goes by the file
// extension; `source` by originalName, which only uploads through the Postiz
// UI set, so files added by agents, the AI generator or the public API count
// as generated.
export class MediaLibraryQueryDto extends GetMediaDto {
  @IsOptional()
  @IsIn(['image', 'video'])
  kind?: 'image' | 'video';

  @IsOptional()
  @IsIn(['uploaded', 'generated'])
  source?: 'uploaded' | 'generated';
}
