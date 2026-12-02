import { IsBoolean } from 'class-validator';

export class AgentMenuPreferenceDto {
  @IsBoolean()
  showAgentMenu: boolean;
}
