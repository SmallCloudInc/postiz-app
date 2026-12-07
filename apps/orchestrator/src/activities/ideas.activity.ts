import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { Context } from '@temporalio/activity';
import { IdeasService } from '@gitroom/nestjs-libraries/database/prisma/ideas/ideas.service';

@Injectable()
@Activity()
export class IdeasActivity {
  constructor(private _ideasService: IdeasService) {}

  // One idea wake (ideaWakeWorkflow); retried by the workflow's retry policy,
  // which this reads to log the last attempt
  @ActivityMethod()
  async sendIdeaWake(
    ideaId: string,
    what: 'notes' | 'variations',
    requestId: string
  ) {
    const { attempt, retryPolicy } = Context.current().info;
    await this._ideasService.sendWake(
      ideaId,
      what,
      requestId,
      attempt >= (retryPolicy?.maximumAttempts || attempt)
    );
  }
}
