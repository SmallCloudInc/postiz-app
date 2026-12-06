#!/usr/bin/env bash
# Fixtures for run.sh on the throwaway stack (env.sh), after registering one
# user: a fake X channel (no real token) and posts with no review card,
# written as Postiz stores them once published (state PUBLISHED, releaseId =
# the X status id, releaseURL), plus one card planned with plan-day.
P="docker exec sma66-postgres psql -U sma66 -d sma66 -At -c"
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
    values ('sma66-x', 'sma66-x-internal', '$ORG', 'SMA66 X', 'x', 'social', 'not-a-real-token', 'sma66local', now())
    on conflict do nothing;" >/dev/null
# id | state | publishDate (UTC) | releaseId | parent | deleted | content
post() {
  rid=$([ "$4" = - ] && echo NULL || echo "'$4'")
  url=$([ "$4" = - ] && echo NULL || echo "'https://x.com/sma66local/status/$4'")
  par=$([ "$5" = - ] && echo NULL || echo "'$5'")
  del=$([ "$6" = - ] && echo NULL || echo "now()")
  $P "insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"releaseId\", \"releaseURL\", \"parentPostId\", \"deletedAt\", \"updatedAt\")
      values ('$1', '$2', '$3', '$ORG', 'sma66-x', \$c\$$7\$c\$, 'g-$1', $rid, $url, $par, $del, now())
      on conflict (id) do nothing;" >/dev/null
}
post sma66-old1   PUBLISHED 2026-11-20T15:00:00Z 1991000000000000001 -          - '<p>Shipped the boring version first.</p><p>It taught us more than the clever one.</p>'
post sma66-old2   PUBLISHED 2026-11-20T21:30:00Z 1991000000000000002 -          - '<p>Thread: what we cut, 1/2</p>'
post sma66-old2b  PUBLISHED 2026-11-20T21:30:00Z 1991000000000000003 sma66-old2 - '<p>2/2: the dashboard.</p>'
post sma66-old3   PUBLISHED 2026-11-21T14:00:00Z 1991000000000000005 -          - '<p>Published, stats sent with an alias name</p>'
post sma66-draft  DRAFT     2026-12-20T15:00:00Z -                   -          - '<p>A draft with no card</p>'
post sma66-queued QUEUE     2026-12-20T16:00:00Z -                   -          - '<p>Queued, not published yet</p>'
post sma66-gone   PUBLISHED 2026-11-19T15:00:00Z 1991000000000000004 -          y '<p>Published, then deleted in Postiz</p>'
echo "API_KEY=$($P 'select "apiKey" from "Organization" limit 1;')"
