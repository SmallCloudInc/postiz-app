import { IsIn } from 'class-validator';

export class StatsWakeDto {
  // the window the wake is for
  @IsIn(['1h', '24h', '7d'])
  window: string;
}
