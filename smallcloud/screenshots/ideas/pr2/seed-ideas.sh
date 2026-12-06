#!/usr/bin/env bash
# The ideas of Paper's "Ideas / Board", through the real routes.
cd "$(dirname "$0")"; . ../env.sh
python3 - "$IDEAS_URL" "$(cat $IDEAS_LOG/auth)" "$(cat $IDEAS_LOG/key)" <<'P'
import json,sys,urllib.request as u
url,auth,key=sys.argv[1:]
def call(m,p,b=None,api=False):
    r=u.Request(url+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={'Content-Type':'application/json',**({'Authorization':key} if api else {'auth':auth})})
    return json.load(u.urlopen(r))
rows=[('unassigned','What my agents cost per day','Under a cent metered, about $16 at list price. Show the actual report.','Costs',0),('unassigned','138 GB of leftover worktrees','Agents never clean up after themselves. What I run now.','Agents',0),('unassigned','Coil whine that was just fan spikes','Blamed the power supply first. It was the fan curve.','Hardware',0),('unassigned','Watch it work, then take over','The handoff moment in Crew, and why it needs a person.','Crew',0),
('todo','/tmp was full on day one','Moved the heavy work to Linux and hit a limit macOS never showed me.','Linux',0),
('in_progress','The approval card is the email draft','Show the finished email. Don’t ask “should I send one?”','Crew',5),('in_progress','CI moved off the Mac mini','Three VMs on the Framework Desktop, and the mini can breathe again.','Hardware',4),('in_progress','“Cannot start computer” was a billing error','Out of credit, and every fallback was only another model.','Agents',3),
('done','Three machines, one app','How the mini, the desktop and the laptop split the work.','Setup',2),('done','A shared wiki for my agents','One memory that every agent reads before it starts.','Setup',3)]
for s,t,b,l,n in rows[::-1]:
    i=call('POST','/ideas',{'text':t+'\n'+b,'status':s})['id']; call('PATCH','/ideas/'+i,{'labels':[l]})
    if n:
        r=call('POST',f'/ideas/{i}/notes-request',{})['notesRequest']['id']
        call('POST',f'/public/v1/ideas/{i}/notes',{'requestId':r,'notes':[{'text':f'Note {k+1}','sourceLabel':'Seed'} for k in range(n)]},True)
print('seeded',len(rows))
P
