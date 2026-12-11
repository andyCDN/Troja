"""League-wide verified team totals; map columns by their actual headers."""
import json,re
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import update_trojaflow as u
ABBR=["KAR","BOR","TRA","MAR","HHHC","DAL","TAIF","VIT","HUD","BVE","TRO","VÄS","KUN","HAN","GRÄ","TYR","MHC","GRU","MÖR","NSK"]
PREFIXES=("","/District/Smaland/TrojaLjungby","/District/Blekinge/KarlskronaHK","/District/Goteborg/KungalvsIK")
def number(x):
    return float(x.replace(",",".").replace("%","").replace("−","-"))
def extract(soup,required,teams):
    result={}
    for table in soup.find_all("table"):
        fields=None
        for tr in table.find_all("tr"):
            c=[x for x in u.cells(tr) if x]
            if set(required).issubset(c) and "Team" in c and "GP" in c:
                fields=c
                continue
            if fields is None or len(c)!=len(fields):continue
            row=dict(zip(fields,c))
            if row.get("Team") not in ABBR:continue
            i=ABBR.index(row["Team"])
            if int(row["GP"])!=teams[i]["gp"]:continue
            result[i]={k:number(row[k]) for k in required if k not in ("Team","GP")}
    if len(result)!=len(teams):raise ValueError(f"{required}: matched {len(result)}/{len(teams)}")
    return result
def get(kind,requirements,teams):
    errors=[]
    for prefix in PREFIXES:
        path=prefix+"/Teams/Statistics/"+kind+"/21044"
        try:
            soup=u.download(path)
            return [extract(soup,r,teams) for r in requirements],u.BASE+path
        except Exception as e:errors.append(str(e))
    raise RuntimeError(kind+": "+"; ".join(errors))
def main():
    season=json.loads(Path("data/season.json").read_text());teams=season["teams"]
    (sc,go),src=get("ScoringAndGoalkeeping",[["GF","SSG","SOG","SG%"],["GA","SVS","SOG","SVS%"]],teams)
    rows=[]
    for i,t in enumerate(teams):
        a,b=sc[i],go[i];sf,sa=a["SOG"],b["SOG"]
        if not (sf>0 and sa>0 and abs(sf-a["GF"]-a["SSG"])<2 and abs(sa-b["GA"]-b["SVS"])<2 and abs(100*a["GF"]/sf-a["SG%"])<.1 and abs(100*b["SVS"]/sa-b["SVS%"])<.1):raise ValueError("Invalid shot/goal totals "+ABBR[i])
        rows.append({"i":i,"gp":t["gp"],"shotsFor":int(sf),"shotsAgainst":int(sa),"gf":int(a["GF"]),"ga":int(b["GA"]),"saves":int(b["SVS"]),"shootingPct":a["SG%"],"savePct":b["SVS%"]})
    sources=[src]
    try:
        (pp,pk),src=get("PowerplayAndPenaltyKilling",[["ADV.","PPGF","PP%"],["PPGA","PK%"]],teams)
        for i,r in enumerate(rows):
            p,k=pp[i],pk[i]
            if p["ADV."]<=0 or abs(100*p["PPGF"]/p["ADV."]-p["PP%"])>.1 or not 0<=k["PK%"]<=100:raise ValueError("Invalid special teams percentages")
            r.update({"ppOpportunities":int(p["ADV."]),"ppGoals":int(p["PPGF"]),"pkGoalsAgainst":int(k["PPGA"]),"powerplayPct":p["PP%"],"penaltyKillPct":k["PK%"]})
        sources.append(src)
    except Exception as e:
        print("Special teams unavailable:",e)
        for r in rows:
            for k in ("ppOpportunities","ppGoals","pkGoalsAgainst","powerplayPct","penaltyKillPct"):r.pop(k,None)
    now=datetime.now(ZoneInfo("Europe/Stockholm")).isoformat(timespec="seconds")
    out={"version":1,"series":"21044","updatedAt":now,"seasonKey":[[t["gp"],t["pts"],t["gd"]] for t in teams],"teams":rows,"sources":sources}
    Path("data/team-factors.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n")
    troja=rows[10]
    legacy={"version":1,"played":troja["gp"],"updatedAt":now,"shotsFor":troja["shotsFor"],"shotsAgainst":troja["shotsAgainst"],"shotShare":troja["shotsFor"]/(troja["shotsFor"]+troja["shotsAgainst"]),"shootingPct":troja["shootingPct"],"savePct":troja["savePct"],"sources":sources}
    for k in ("powerplayPct","penaltyKillPct"):
        if k in troja:legacy[k]=troja[k]
    Path("data/underlying.json").write_text(json.dumps(legacy,ensure_ascii=False)+"\n")
    print("Validated league totals:",len(rows),"teams; special teams:",len(sources)==2,"Troja:",legacy)
if __name__=="__main__":main()
