import { IsDefined, IsIn } from 'class-validator';

export class SelectVariantDto {
  @IsDefined()
  @IsIn(['A', 'B', 'C'])
  variant: 'A' | 'B' | 'C';
}
