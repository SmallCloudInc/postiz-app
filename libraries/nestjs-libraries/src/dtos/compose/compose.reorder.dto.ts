import { ArrayMaxSize, ArrayMinSize, IsArray, IsString } from 'class-validator';

export class ComposeReorderDto {
  // the first queued posts in their new order: exactly the ids of the
  // queue's first N posts, as GET /compose/queue listed them
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  postIds: string[];
}
