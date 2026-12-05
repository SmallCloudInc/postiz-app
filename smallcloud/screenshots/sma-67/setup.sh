#!/usr/bin/env bash
# Fixtures on the throwaway sma67-postgres: one org, a fake X channel (no
# real token) and posts sma67-p1..p9, each with or without a review card.
# Each post is first written the way it is before its publish is confirmed;
# run.sh then calls the real PostsService path.
P="docker exec sma67-postgres psql -U sma67 -d sma67 -At -c"
$P "delete from \"PostReview\"; delete from \"Post\"; delete from \"Integration\"; delete from \"Organization\";" >/dev/null
$P "insert into \"Organization\" (id, name, \"updatedAt\") values ('sma67-org', 'SMA67', now());
    insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
      values ('sma67-x', 'sma67-x-internal', 'sma67-org', 'SMA67 X', 'x', 'social', 'not-a-real-token', 'sma67local', now());" >/dev/null
# post id, state, releaseId, releaseURL, card (y/n), updatedAt (when it was marked PUBLISHED)
post() {
  rid=$([ "$3" = NULL ] && echo NULL || echo "'$3'"); url=$([ "$4" = NULL ] && echo NULL || echo "'$4'")
  $P "insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"releaseId\", \"releaseURL\", \"updatedAt\")
      values ('$1', '$2', now(), 'sma67-org', 'sma67-x', 'SMA67 $1', '$1', $rid, $url, $6);" >/dev/null
  [ "$5" = y ] && $P "insert into \"PostReview\" (id, \"postId\", \"organizationId\", variants, \"originalText\", status, \"plannedSlot\", \"updatedAt\")
      values ('card-$1', '$1', 'sma67-org', '{\"A\":\"x\"}', 'x', 'scheduled', now(), now());" >/dev/null
  true
}
post sma67-p1 QUEUE     NULL    NULL y "now()"                              # publishes now (updatePost)
post sma67-p2 PUBLISHED missing NULL y "now() - interval '8 days'"          # released 8 days ago, id connected now: all 3 windows overdue
post sma67-p3 PUBLISHED missing NULL y "now() - interval '59 minutes'"      # 1h window due in ~1 minute, worker taken down across it
post sma67-p4 PUBLISHED missing NULL y "now() - interval '8 days'"          # Social answers 500 to its 1h window
post sma67-p5 QUEUE     NULL    NULL n "now()"                              # no card
post sma67-p6 DRAFT     NULL    NULL y "now()"                              # card, still a draft
post sma67-p7 QUEUE     NULL    NULL y "now()"                              # card, published with releaseId 'missing'
post sma67-p8 QUEUE     NULL    NULL y "now()"                              # card, X article saved as a draft (generic URL)
post sma67-p9 QUEUE     NULL    NULL y "now()"                              # card, published with the env unset
$P "select id, state, coalesce(\"releaseId\",'-'), (select count(*) from \"PostReview\" r where r.\"postId\"=p.id) as card, \"updatedAt\" from \"Post\" p order by id;"
