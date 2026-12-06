import { log, proxyActivities } from '@temporalio/workflow';
import { IdeasActivity } from '@gitroom/orchestrator/activities/ideas.activity';

// Six attempts, as reviewStatsWorkflow: the first, then five retries 2s, 4s,
// 8s, 16s and 32s apart. Then the wake is logged and abandoned; Social's
// morning check still finds the open request.
const { sendIdeaWake } = proxyActivities<IdeasActivity>({
  startToCloseTimeout: '2 minute',
  taskQueue: 'main',
  retry: {
    initialInterval: '2 seconds',
    backoffCoefficient: 2,
    maximumInterval: '2 minutes',
    maximumAttempts: 6,
  },
});

// Wakes Social when he asks for notes or variations on an idea
// (IdeasService.startWake)
export async function ideaWakeWorkflow({
  ideaId,
  what,
  requestId,
}: {
  ideaId: string;
  what: 'notes' | 'variations';
  requestId: string;
}) {
  try {
    await sendIdeaWake(ideaId, what, requestId);
  } catch (err) {
    log.warn(`Idea wake ${what} ${requestId} abandoned`, {
      error: (err as Error)?.message,
    });
  }
}
