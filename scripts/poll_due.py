"""Decide whether a scheduled poll needs to access Swehockey.

All time comparisons use Swedish local time. No network calls.
A game is due from its scheduled start + 135 minutes until it disappears
from the validated remaining-fixture list (or is rescheduled).
"""
import argparse
import json
import os
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ZONE = ZoneInfo("Europe/Stockholm")
EXPECTED_DURATION = timedelta(minutes=135)
RESERVE = "15 22,5 * * *"

def read(name, root=Path("data")):
    p = root / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

def due_games(data, now):
    if not data:
        return []
    due = []
    for g in data.get("games", []):
        if g.get("dateInferred"):
            # Inferred dates are not reliable enough for precise polling.
            # Once the inferred day has passed, retry until the fixture is resolved.
            try:
                if now.date() > datetime.fromisoformat(g["date"]).date():
                    due.append({"date": g["date"], "time": g.get("time"), "h": g["h"], "a": g["a"]})
            except (ValueError, KeyError, TypeError):
                pass
            continue
        try:
            start = datetime.fromisoformat(g["date"] + "T" + g["time"]).replace(tzinfo=ZONE)
        except (ValueError, KeyError, TypeError):
            # Unknown kickoff is covered by the reserve runs.
            continue
        if now >= start + EXPECTED_DURATION:
            due.append({"date": g["date"], "time": g["time"], "h": g["h"], "a": g["a"]})
    return due

def feedback_current(south, feedback):
    if not south or not feedback or not feedback.get("wishes"):
        return False
    def match(g):
        return [g.get(k) for k in ("date","time","h","a","hg","ag","venue")]
    try:
        key=json.dumps([south["asOf"],[[t[k] for k in ("i","gp","pts","gd","rank")] for t in south["teams"]],
                        [match(g) for g in south["games"]],[match(g) for g in south["recentResults"]]],
                       ensure_ascii=False,separators=(",",":"))
        return feedback.get("dataKey")==key
    except (KeyError,TypeError):
        return False

def decision(now, event, schedule, south, north, analytics, feedback=None):
    if event != "schedule":
        return True, "manual or code change", []
    if schedule == RESERVE:
        return True, "evening or morning reserve", []
    if not south or not north:
        return True, "missing fixture data", []
    due = [{"series": "south", **g} for g in due_games(south, now)]
    due += [{"series": "north", **g} for g in due_games(north, now)]
    if due:
        return True, "unconfirmed results after expected finish", due
    last = (analytics or {}).get("history") or []
    if not last or last[-1].get("played") != len(south.get("recentResults", [])) or last[-1].get("northPlayed") != len(north.get("recentResults", [])):
        return True, "previous forecast update incomplete", []
    if feedback is not None and not feedback_current(south, feedback):
        return True, "previous feedback forecast update incomplete", []
    return False, "no outstanding match result", []

def self_test():
    south = {"games": [{"date": "2026-12-11", "time": "19:00", "h": 10, "a": 11}], "recentResults": []}
    north = {"games": [{"date": "2026-12-11", "time": "19:10", "h": 1, "a": 2}], "recentResults": []}
    analytics = {"history": [{"played": 0, "northPlayed": 0}]}
    def at(hour, minute, s=south, n=north, event="schedule", schedule="*/5 * * * *", a=analytics):
        now=datetime(2026,12,11,hour,minute,tzinfo=ZONE)
        return decision(now,event,schedule,s,n,a)
    assert at(21,10)[0] is False
    assert len(at(21,15)[2]) == 1
    assert len(at(21,20)[2]) == 1
    assert len(at(21,25)[2]) == 2
    finished = {"games": [], "recentResults": [{}]}
    complete = {"history": [{"played": 1, "northPlayed": 1}]}
    assert at(21,30,finished,finished,a=complete)[0] is False
    assert at(23,15,finished,finished,schedule=RESERVE,a=complete)[0] is True
    assert at(6,15,finished,finished,schedule=RESERVE,a=complete)[0] is True
    assert at(21,30,finished,finished,a=analytics)[0] is True
    postponed={"games":[{"date":"2026-12-12","time":"19:00","h":10,"a":11}],"recentResults":[]}
    assert at(21,30,postponed,{"games":[],"recentResults":[]})[0] is False
    summer=datetime(2027,6,1,21,15,tzinfo=ZONE)
    assert len(due_games({"games":[{"date":"2027-06-01","time":"19:00","h":1,"a":2}]},summer))==1
    inferred={"games":[{"date":"2026-12-10","dateInferred":True,"h":10,"a":11}]}
    assert len(due_games(inferred,datetime(2026,12,11,12,tzinfo=ZONE)))==1
    print("Match polling gate: all tests passed")

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args=parser.parse_args()
    if args.self_test:
        self_test()
    else:
        now=datetime.now(ZONE)
        event=os.environ.get("EVENT_NAME","workflow_dispatch")
        schedule=os.environ.get("EVENT_SCHEDULE","")
        run,reason,due=decision(now,event,schedule,read("season.json"),read("north.json"),read("analytics.json"),read("feedback.json") or {})
        mode="poll" if event=="schedule" and schedule!=RESERVE else "reserve"
        print(json.dumps({"localTime":now.isoformat(),"run":run,"reason":reason,"due":due},ensure_ascii=False))
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"],"a",encoding="utf-8") as out:
                out.write("run="+str(run).lower()+"\nmode="+mode+"\n")
