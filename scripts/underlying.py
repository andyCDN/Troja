"""Read official Troja team-level shots, saves and special teams. No invented values."""
import json,re
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import update_trojaflow as u
def get(kind,headers,gp):
    for prefix in ("", "/District/Blekinge/KarlskronaHK", "/District/Smaland/TrojaLjungby", "/District/Sodermanland/Nykoping"):
        try:
            path=prefix+"/Teams/Statistics/"+kind+"/21044"
            soup=u.download(path)
            tables={}
            for table in soup.find_all("table"):
                rows=[[x for x in u.cells(tr) if x] for tr in table.find_all("tr")]
                for header in headers:
                    if not any(all(k in " ".join(c).upper().split() for k in header) for c in rows):continue
                    for row in rows:
                        if "TRO" not in row:continue
                        j=row.index("TRO");v=row[j+1:]
                        if len(v)<5 or int(v[0])!=gp:continue
                        tables[" ".join(header)]=v
            if len(tables)==len(headers):return tables,u.BASE+path
        except Exception as e: print(kind,prefix,str(e))
    raise RuntimeError("Missing or stale "+kind+" table")
def number(x):return float(x.replace(",",".").replace("%",""))
def main():
    season=json.loads(Path("data/season.json").read_text());gp=season["teams"][10]["gp"]
    shots,url=get("ScoringAndGoalkeeping",[["GF","SSG","SOG","SG%"],["GA","SVS","SOG","SVS%"]],gp)
    a=shots["GF SSG SOG SG%"];b=shots["GA SVS SOG SVS%"]
    sf,sa=int(a[3]),int(b[3])
    if sf<=0 or sa<=0:raise ValueError("Invalid shot totals")
    out={"version":1,"played":gp,"updatedAt":datetime.now(ZoneInfo("Europe/Stockholm")).isoformat(timespec="seconds"),"shotsFor":sf,"shotsAgainst":sa,"shotShare":sf/(sf+sa),"shootingPct":number(a[5]),"savePct":number(b[4]),"sources":[url]}
    try:
        # Official table names vary; detect the two efficiency columns.
        pp,src=get("PowerplayAndPenaltyKilling",[["PP%"],["PK%"]],gp)
        out["powerplayPct"]=number(pp["PP%"][3]);out["penaltyKillPct"]=number(pp["PK%"][2]);out["sources"].append(src)
        if not (0<=out["powerplayPct"]<=100 and 0<=out["penaltyKillPct"]<=100):raise ValueError("Invalid special teams percentages")
    except Exception as e:
        print("Special teams unavailable:",e)
        out.pop("powerplayPct",None);out.pop("penaltyKillPct",None)
    Path("data/underlying.json").write_text(json.dumps(out,ensure_ascii=False)+"\n")
    print(out)
if __name__=="__main__":main()
