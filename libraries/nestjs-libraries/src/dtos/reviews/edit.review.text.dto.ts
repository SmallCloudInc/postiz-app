import { IsDefined, IsString, MinLength } from 'class-validator';

export class EditReviewTextDto {
  @IsDefined()
  @IsString()
  @MinLength(1)
  content: string;
}
