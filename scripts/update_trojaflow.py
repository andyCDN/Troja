"""Download and validate Hockeyettan Södra 2026/27 data for Trojaflow."""
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.request import Request, urlopen

from bs4 import BeautifulSoup

BASE = "https://stats.swehockey.se"
ROOT = "/ScheduleAndResults/"
CLUB = "/District/Smaland/TrojaLjungby/ScheduleAndResults/"
ID = "21044"
NAMES = ["Karlskrona HK","Borås HC","Tranås AIF","Mariestad BoIS HC","Halmstad Hammers HC","HC Dalen","Tingsryds AIF","HC Vita Hästen","Huddinge IK","Boro/Vetlanda HC","IF Troja-Ljungby","Västerviks IK","Kungälvs IK","Hanvikens SK","Grästorps IK","Tyringe SoSS","Mjölby HC","Grums IK","Mörrums GoIS IK","Nyköpings SK"]
def clean(s):
    return " ".join(s.split())
LOOKUP = {clean(n).casefold(): i for i,n in enumerate(NAMES)}
LOOKUP.update({"if troja/ljungby":10,"troja-ljungby":10,"hanvikens sk":13,"tyresö hanviken hockey":13,"hanviken":13,"halmstad hammers":4,"boro/vetlanda":9,"nyköpings sk":19,"vita hästen":7,"mörrums gois ik":18})
def team(s):
    return LOOKUP.get(clean(s).casefold())
def download(path):
    req = Request(BASE + path, headers={"User-Agent":"Trojaflow/0.3 (public hockey statistics dashboard)","Accept":"text/html"})
    with urlopen(req, timeout=30) as f:
        return BeautifulSoup(f.read(), "html.parser")
def cells(row):
    return [clean(c.get_text(" ",strip=True)) for c in row.find_all(["td","th"], recursive=False)]
def parse_standings(soup):
    for table in soup.find_all("table"):
        rows = {}
        for tr in table.find_all("tr"):
            c = cells(tr)
            j=next((k for k,x in enumerate(c) if team(x) is not None),None)
            if j is None or j==0: continue
            idx=team(c[j])
            # Some layouts add logo columns; extract numeric cells in their original order.
            nums=[x.replace("−","-").replace("+","").rstrip(".") for x in c[j+1:] if re.fullmatch(r"[+−-]?\d+\.?","".join(x.split()))]
            ranks=[x.rstrip(".") for x in c[:j] if re.fullmatch(r"\d+\.?",x)]
            if len(nums)<6 or not ranks: continue
            try:
                rank,gp,gd,pts = int(ranks[-1]),int(nums[0]),int(nums[4]),int(nums[5])
            except ValueError:
                continue
            rows[idx]={"i":idx,"rank":rank,"gp":gp,"gd":gd,"pts":pts}
        if len(rows)==20 and sorted(t["rank"] for t in rows.values())==list(range(1,21)):
            return [rows[i] for i in range(20)]
    sample=[cells(tr) for tr in soup.find_all("tr") if any(team(x) is not None for x in cells(tr))][:4]
    raise ValueError(f"No complete 20-team standings table; title={soup.title.get_text(strip=True) if soup.title else None}; sample={sample}")
PAIR = re.compile(r"\s+(?:-|–|—)\s+")
DATE = re.compile(r"\b(202[67]-\d\d-\d\d)\b")
TIME = re.compile(r"\b([012]\d:[0-5]\d)\b")
SCORE = re.compile(r"^\s*(\d{1,2})\s*[-–:]\s*(\d{1,2})(?:\s*(?:\([^)]+\)|[A-Za-z]+))*\s*$")
def parse_schedule(soup):
    best=[]
    for table in soup.find_all("table"):
        result=[]; date=None
        for tr in table.find_all("tr"):
            c=cells(tr)
            if not c: continue
            m=DATE.search(" ".join(c[:2]))
            if m: date=m[1]
            if not date: continue
            for j,cell in enumerate(c):
                parts=PAIR.split(cell)
                if len(parts)==2 and team(parts[0]) is not None and team(parts[1]) is not None:
                    h,a=map(team,parts)
                    time=TIME.search(" ".join(c[:j]))
                    score=SCORE.fullmatch(c[j+1]) if len(c)>j+1 else None
                    g={"date":date,"h":h,"a":a,"time":time[1] if time else "","venue":c[j+2] if len(c)>j+2 else ""}
                    if score:
                        g.update(hg=int(score[1]),ag=int(score[2]))
                    result.append(g)
                    break
        if len(result)>len(best): best=result
    if len(best)!=380:
        raise ValueError(f"Expected 380 league fixtures, found {len(best)}; sample={best[:3]}")
    if len({(g["h"],g["a"]) for g in best})!=380 or any(g["h"]==g["a"] for g in best):
        raise ValueError("Schedule is not a double round robin")
    return sorted(best,key=lambda g:(g["date"],g["time"],g["h"],g["a"]))
def validate(teams,games,previous=None):
    if len(teams)!=20 or len(games)!=380: raise ValueError("Incomplete data")
    recent=[g for g in games if "hg" in g]
    future=[g for g in games if "hg" not in g]
    count=Counter(); gd=Counter(); rem=Counter()
    for g in recent:
        if g["hg"]==g["ag"]: raise ValueError("Unfinished or tied result")
        count.update([g["h"],g["a"]])
        diff=g["hg"]-g["ag"]
        gd[g["h"]]+=diff;gd[g["a"]]-=diff
    for g in future: rem.update([g["h"],g["a"]])
    for t in teams:
        i=t["i"]
        if count[i]!=t["gp"] or gd[i]!=t["gd"] or rem[i]+t["gp"]!=38 or not 0<=t["pts"]<=3*t["gp"]:
            raise ValueError(f"Schedule/standings mismatch: {NAMES[i]} played {count[i]}/{t['gp']} GD {gd[i]}/{t['gd']}")
    if sum(t["pts"] for t in teams)!=3*len(recent):
        raise ValueError("Points total mismatch")
    minimum=previous.get("played",182) if previous else 182
    if len(recent)<minimum: raise ValueError(f"Stale source: {len(recent)} finished games, minimum {minimum}")
    return recent,future
def save_preliminary(previous, games, now):
    """Keep provisional scores separate from the verified season and archive."""
    if not previous:
        return
    remaining={(g["h"],g["a"],g["date"]):g for g in previous.get("games",[])}
    provisional=[]
    for g in games:
        if (g["h"],g["a"],g["date"]) not in remaining or "hg" not in g:
            continue
        if g["hg"] == g["ag"]:
            continue
        periods=re.findall(r"(\d+)\s*[-–:]\s*(\d+)",g.get("venue",""))
        if len(periods)<3:
            continue
        rh=sum(int(x[0]) for x in periods[:3])
        ra=sum(int(x[1]) for x in periods[:3])
        if rh==ra and min(g["hg"],g["ag"])==rh and abs(g["hg"]-g["ag"])==1:
            points=[2,1] if g["hg"]>g["ag"] else [1,2]
        elif rh!=ra and (rh,ra)==(g["hg"],g["ag"]):
            points=[3,0] if rh>ra else [0,3]
        else:
            continue
        try:
            start=datetime.fromisoformat(g["date"]+"T"+g["time"]).replace(tzinfo=now.tzinfo)
            if (now-start).total_seconds()<135*60:
                continue
        except (ValueError,KeyError,TypeError):
            continue
        provisional.append({**g,"points":points,"status":"preliminary"})
    Path("data/preliminary.json").write_text(json.dumps({"updatedAt":now.isoformat(),"source":BASE+ROOT+"Schedule/"+ID,"results":provisional},ensure_ascii=False)+"\n",encoding="utf-8")

def refresh():
    path=Path("data/season.json")
    previous=json.loads(path.read_text()) if path.exists() else None
    errors=[]
    for prefix,standings_kind in ((ROOT,"Overview/"),(CLUB,"Overview/"),("/District/Goteborg/KungalvsIK/ScheduleAndResults/","Overview/"),(ROOT,"Standings/"),(CLUB,"Standings/")):
        try:
            teams=parse_standings(download(prefix+standings_kind+ID))
            games=parse_schedule(download(prefix+"Schedule/"+ID))
            now=datetime.now(ZoneInfo("Europe/Stockholm"))
            save_preliminary(previous,games,now)
            recent,future=validate(teams,games,previous)
            now=datetime.now(ZoneInfo("Europe/Stockholm"))
            out={"version":1,"season":"2026/27","series":ID,"asOf":now.date().isoformat(),"updatedAt":now.isoformat(timespec="seconds"),"played":len(recent),"teams":teams,"recentResults":recent,"games":future,"source":BASE+prefix+"Schedule/"+ID}
            save_preliminary(out,games,now)
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
            print(f"Validated {len(recent)} results and {len(future)} remaining fixtures")
            return
        except Exception as e:
            errors.append(f"{prefix}: {e}")
    raise RuntimeError("; ".join(errors))
if __name__=="__main__":
    refresh()
