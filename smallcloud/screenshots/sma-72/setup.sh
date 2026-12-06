#!/usr/bin/env bash
# Fixtures for run.sh on the throwaway stack (env.sh), after registering one
# user: a fake X channel (no real token) and 62 ET days of review cards,
# written as Postiz stores them: 3 post cards a day at 9:00, 12:30 and 20:00
# ET (published, with stats history) and 2 reply cards a day at midnight ET,
# plus a few one-off cards: an edited one, a failed one, a queued one, a
# draft, a deleted one, and a published post with no card that run.sh
# backfills through ingest-stats.
P="docker exec sma72-postgres psql -U sma72 -d sma72 -At -c"
ORG=$($P 'select id from "Organization" limit 1;')
$P "insert into \"Integration\" (id, \"internalId\", \"organizationId\", name, \"providerIdentifier\", type, token, profile, \"updatedAt\")
    values ('sma72-x', 'sma72-x-internal', '$ORG', 'SMA72 X', 'x', 'social', 'not-a-real-token', 'sma72local', now())
    on conflict do nothing;" >/dev/null

# 62 days, Oct 5 to Dec 5 2026 (ET): the post rows, then their cards
$P "
insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"releaseId\", \"releaseURL\", \"updatedAt\")
select 'sma72-' || to_char(d, 'MMDD') || '-' || s.n,
       'PUBLISHED',
       (d + s.t) at time zone 'America/Toronto',
       '$ORG', 'sma72-x',
       '<p>Post ' || s.n || ' of ' || to_char(d, 'Mon DD') || '</p>',
       'g-' || to_char(d, 'MMDD') || '-' || s.n,
       '19920' || to_char(d, 'MMDD') || s.n,
       'https://x.com/sma72local/status/19920' || to_char(d, 'MMDD') || s.n,
       now()
from generate_series('2026-10-05'::timestamp, '2026-12-05'::timestamp, interval '1 day') d,
     (values (1, interval '9 hours'), (2, interval '12 hours 30 minutes'), (3, interval '20 hours')) s(n, t);

insert into \"PostReview\" (id, \"postId\", \"organizationId\", variants, \"selectedVariant\", \"originalText\", status, card, \"plannedSlot\", \"latestStats\", \"statsHistory\", \"statsUpdatedAt\", \"updatedAt\")
select gen_random_uuid(), p.id, '$ORG',
       json_build_object('A', 'Hook A ' || p.id, 'B', 'Hook B ' || p.id, 'C', 'Hook C ' || p.id)::text,
       (array['A','B','C'])[1 + (extract(day from p.\"publishDate\")::int % 3)],
       'Hook A ' || p.id,
       'scheduled',
       json_build_object('format', (array['build_log','how_to','wins_list','other'])[1 + (extract(day from p.\"publishDate\")::int % 4)])::text,
       p.\"publishDate\",
       json_build_object('impressions', 900 + extract(doy from p.\"publishDate\")::int, 'likes', 20)::text,
       json_build_array(
         json_build_object('capturedAt', to_char((p.\"publishDate\" + interval '65 minutes') at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.000\"Z\"'), 'metrics', json_build_object('impressions', 100, 'likes', 3)),
         json_build_object('capturedAt', to_char((p.\"publishDate\" + interval '25 hours') at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.000\"Z\"'), 'metrics', json_build_object('impressions', 900 + extract(doy from p.\"publishDate\")::int, 'likes', 20))
       )::text,
       p.\"publishDate\" + interval '25 hours',
       now()
from \"Post\" p where p.id like 'sma72-1%' or p.id like 'sma72-0%';

-- 2 reply cards a day, at midnight ET (as plan-replies stores them)
insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"releaseId\", \"releaseURL\", \"updatedAt\")
select 'sma72-r' || to_char(d, 'MMDD') || '-' || n,
       case when n = 1 then 'PUBLISHED'::\"State\" else 'DRAFT'::\"State\" end,
       case when n = 1 then (d + interval '15 hours') at time zone 'America/Toronto' else d at time zone 'America/Toronto' end,
       '$ORG', 'sma72-x', '<p>Reply ' || n || '</p>', 'g-r' || to_char(d, 'MMDD') || '-' || n,
       case when n = 1 then '19930' || to_char(d, 'MMDD') end,
       case when n = 1 then 'https://x.com/sma72local/status/19930' || to_char(d, 'MMDD') end,
       now()
from generate_series('2026-10-05'::timestamp, '2026-12-05'::timestamp, interval '1 day') d, generate_series(1, 2) n;

insert into \"PostReview\" (id, \"postId\", \"organizationId\", variants, \"originalText\", \"approvedText\", status, card, \"plannedSlot\", \"updatedAt\")
select gen_random_uuid(), p.id, '$ORG', json_build_object('A', 'Reply draft ' || p.id)::text, 'Reply draft ' || p.id,
       case when p.state = 'PUBLISHED' then 'Reply as he edited it ' || p.id end,
       case when p.state = 'PUBLISHED' then 'scheduled' else 'planned' end,
       json_build_object('kind', 'reply', 'plannedText', 'Reply as Social sent it ' || p.id, 'targetPostId', '18880' || substr(p.id, 8, 4),
                         'targetUrl', 'https://x.com/someone/status/18880' || substr(p.id, 8, 4), 'targetText', 'The post he replies to',
                         'authorHandle', 'someone', 'authorFollowers', 1200, 'whyReply', 'On topic')::text,
       ('2026-' || substr(p.id, 8, 2) || '-' || substr(p.id, 10, 2))::timestamp at time zone 'America/Toronto',
       now()
from \"Post\" p where p.id like 'sma72-r%';
" >/dev/null

# one-off cards on Dec 1: edited on the board, failed, queued, a draft, and a
# deleted post that keeps its card row
$P "
update \"PostReview\" set \"approvedText\" = 'His edit of post 1', status = 'scheduled' where \"postId\" = 'sma72-1201-1';
update \"Post\" set state = 'ERROR', \"releaseId\" = null, \"releaseURL\" = null where id = 'sma72-1201-2';
update \"PostReview\" set \"latestStats\" = null, \"statsHistory\" = null, \"statsUpdatedAt\" = null where \"postId\" = 'sma72-1201-2';
update \"Post\" set state = 'QUEUE', \"releaseId\" = null, \"releaseURL\" = null where id = 'sma72-1205-3';
update \"Post\" set state = 'DRAFT', \"releaseId\" = null, \"releaseURL\" = null where id = 'sma72-1205-2';
update \"PostReview\" set status = 'planned' where \"postId\" = 'sma72-1205-2';
update \"Post\" set \"deletedAt\" = now() where id = 'sma72-1202-3';
insert into \"Post\" (id, state, \"publishDate\", \"organizationId\", \"integrationId\", content, \"group\", \"releaseId\", \"releaseURL\", \"updatedAt\")
values ('sma72-old', 'PUBLISHED', '2026-11-03T16:00:00Z', '$ORG', 'sma72-x', '<p>Published before the board</p>', 'g-old', '1992000000000000099', 'https://x.com/sma72local/status/1992000000000000099', now());
" >/dev/null
echo "API_KEY=$($P 'select "apiKey" from "Organization" limit 1;')"
