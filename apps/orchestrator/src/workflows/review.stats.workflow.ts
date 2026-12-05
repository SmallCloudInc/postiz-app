import { log, proxyActivities, sleep } from '@temporalio/workflow';
import { PostActivity } from '@gitroom/orchestrator/activities/post.activity';

// Six attempts per window: the first, then five retries 2s, 4s, 8s, 16s and
// 32s apart (doubling, capped at 2 minutes). Then the window is logged and
// abandoned; the next window still runs.
const { sendReviewStats } = proxyActivities<PostActivity>({
  startToCloseTimeout: '2 minute',
  taskQueue: 'main',
  retry: {
    initialInterval: '2 seconds',
    backoffCoefficient: 2,
    maximumInterval: '2 minutes',
    maximumAttempts: 6,
  },
});

const HOUR = 3600000;
const WINDOWS = [
  { window: '1h', after: HOUR },
  { window: '24h', after: 24 * HOUR },
  { window: '7d', after: 7 * 24 * HOUR },
];

// Wakes Social at 1h, 24h and 7d after a reviewed post published
// (PostsService.startReviewStats), one window after the other. The sleeps
// are durable timers: a window that came due while the worker was down is
// sent as soon as it is back, late, and overdue windows go out in order.
export async function reviewStatsWorkflow({
  postId,
  publishedAt,
}: {
  postId: string;
  publishedAt: string;
}) {
  const published = new Date(publishedAt).getTime();
  for (const { window, after } of WINDOWS) {
    const wait = published + after - Date.now();
    if (wait > 0) {
      await sleep(wait);
    }

    try {
      await sendReviewStats(postId, window, publishedAt);
    } catch (err) {
      log.warn(`Review stats wake review-stats:${postId}:${window} abandoned`, {
        error: (err as Error)?.message,
      });
    }
  }
}
