#!/usr/bin/env python3
# Writes the run's weekly payloads (invented figures) into the folder given:
# live.json has exactly the keys Social pushes today, full.json every section
# SMALLCLOUD.md names, odd.json sections of the wrong shape.
import json, sys, datetime as d
out = sys.argv[1]
def post(i, day, hour, summary, n, **more):
    at = d.datetime.fromisoformat(day) + d.timedelta(hours=hour)
    return {"id": f"19960880000000000{i:02}", "url": f"https://x.com/desk_tester/status/19960880000000000{i:02}", "kind": "original",
            "createdAt": (at + d.timedelta(hours=5)).isoformat() + ".000Z", "slotET": at.strftime("%a %b %-d, %-I:%M %p ET"),
            "summary": summary, "publicImpressions": n, "likes": n // 40, "replies": n // 90, "quotes": 0, "reposts": 0, "bookmarks": 0, **more}
P = [post(1,"2026-11-30",11.5,"Intro post",810), post(2,"2026-12-01",12,"Three-machine setup",620), post(3,"2026-12-01",13.5,"Shared notes for agents",190),
     post(4,"2026-12-02",20,"Article: one setup for every machine",120), post(5,"2026-12-02",20.5,"Quote of the article",45,kind="quote"),
     post(6,"2026-12-03",10.5,"Ready-for-agent workflow",150), post(7,"2026-12-04",10.5,"A bot that runs workers",24),
     post(8,"2026-12-06",10,"Which bank has an API?",22,note="Posted about 1.5 hours before this snapshot; still accumulating.")]
total = sum(p["publicImpressions"] for p in P)
live = {"weekStart":"2026-11-30","weekEnd":"2026-12-06","timezone":"America/Toronto","capturedAtET":"Sun Dec 6, 2026 11:47 AM ET",
  "source":"Public X metrics read this run.","impressionsNote":"Public impression counts, not verified Home Timeline impressions.","scope":"Original and quote posts only. Replies are excluded.",
  "totals":{"originalAndQuotePosts":8,"originals":7,"quotes":1,"publicImpressions":total,"averagePublicImpressions":round(total/8,1),"publicLikes":48},
  "bestPost":P[0],"worstPost":{**{k:P[6][k] for k in("id","url","kind","slotET","summary","publicImpressions")},"note":"The bank question is lower, but it only went out today."},"posts":P}
def rich(i, day, hour, s, n, topic, typ, hook, length, media, trend, score, **more):
    return post(i, day, hour, s, n, topic=topic, type=typ, hookShape=hook, length=length, media=media, trend=trend, weightedScore=score, **more)
F = [rich(21,"2026-11-23",8.5,"Boring deploys win",2400,"Deploys","build_log","Contrarian claim",212,"screenshot",False,96.5),
     rich(22,"2026-11-24",10.5,"What my agents cost last week",5100,"Agent costs","numbers","Number first",268,"chart",True,240),
     rich(23,"2026-11-25",13,"Posted from the X app",1300,"Desk setup","photo","Question",88,"photo",False,41),
     rich(24,"2026-11-26",10.5,"Five tools I removed",900,"Tools","list","List",540,False,False,22.5),
     rich(25,"2026-11-27",16,"A calm queue beats a calendar",1750,"Writing","opinion","Contrarian claim",141,False,True,58),
     rich(26,"2026-11-28",12.5,"Weekend project thread",310,"Side project","thread","Story",1120,"video",False,6)]
del F[2]["url"]  # made in the X app: known by its tweet id only
t = sum(p["publicImpressions"] for p in F)
full = {"capturedAtET":"Sun Nov 29, 2026 9:30 AM ET","totals":{"originalAndQuotePosts":6,"publicImpressions":t,"averagePublicImpressions":t/6},"medianImpressions30d":1200,"posts":F,
  "top":[{"id":F[1]["id"],"reason":"Opened with a real number; 40 bookmarks."},{"id":F[0]["id"],"reason":"A clear claim people argued with."},{"id":F[4]["id"],"reason":"Short, and on a trending topic."}],
  "bottom":[{"id":F[5]["id"],"reason":"Long thread on a Saturday."},{"id":F[3]["id"],"reason":"A list with no point of view."},{"id":F[2]["id"],"reason":"A photo with little context."}],
  "patterns":["Number-first hooks ran at 4× the median.",{"pattern":"Weekend posts did worst.","evidence":"1 of 1, 0.3× the median"}],
  "hookIdeas":["I deleted half my agents. Output went up.","$14 a day runs my whole team.","The best deploy is the one nobody notices.","My queue has 3 posts in it. That's the point.","What I check before I trust an agent."],
  "proposedChanges":[{"change":"Open two posts with a number","why":"The best post did"},"Skip Saturday","Keep posts under 280 characters"],
  "lastWeekChanges":[{"change":"Post at 10:30 AM","result":"Worked: 2 of the top 3"},{"change":"Add a picture to each post","result":"No clear difference"}],
  "learnings":["Number-first hooks travel furthest","Saturday posts get little reach"],"repliesLine":"14 replies sent; two brought 9 profile visits each."}
odd = {"totals":"lots","medianImpressions30d":"1200","posts":[None,"x",{"id":5,"url":"javascript:alert(1)","summary":"A post with a bad link","publicImpressions":"many"}],"top":{"a":1},"bestPost":"none","patterns":"none","hookIdeas":[None,{},[]],"learnings":[{"title":{"a":1}}],"repliesLine":{"a":1},"unknown":[1]}
for name, p in (("live",live),("full",full),("odd",odd)):
    json.dump({"payload":p}, open(f"{out}/{name}.json","w"))
