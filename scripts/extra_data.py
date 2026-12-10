"""Download northern and historical league data using the official parser."""
import json,re
from pathlib import Path
import update_trojaflow as u
import inspect
ORIGINALS=[inspect.getsource(fn) for fn in (u.parse_standings,u.parse_schedule,u.validate)]
def get(id,n,completed=False):
    for prefix in (u.ROOT,"/District/Norrbotten/Pitea/ScheduleAndResults/","/District/Goteborg/KungalvsIK/ScheduleAndResults/"):
        try:
            soup=u.download(prefix+"Overview/"+id)
            names=[]
            for table in soup.find_all("table"):
                found={}
                for tr in table.find_all("tr"):
                    c=u.cells(tr)
                    for j in range(len(c)-7):
                        if re.fullmatch(r"\d+\.?",c[j]) and not re.fullmatch(r"\d+",c[j+1]) and all(re.fullmatch(r"[+−-]?\d+",x) for x in c[j+2:j+8]):
                            found[int(c[j].rstrip("."))]=c[j+1]
                if sorted(found)==list(range(1,n+1)):
                    names=[found[i] for i in range(1,n+1)];break
            if len(names)!=n: raise ValueError("Standings names not detected")
            u.NAMES=names;u.LOOKUP={u.clean(x).casefold():i for i,x in enumerate(names)}
            # Use generic versions of the existing validated parser.
            for src in ORIGINALS:
                src=src.replace("==20","==len(NAMES)").replace("range(1,21)","range(1,len(NAMES)+1)").replace("range(20)","range(len(NAMES))").replace("!=20","!=len(NAMES)").replace("!=380","!=len(NAMES)*(len(NAMES)-1)").replace("!=38","!=2*(len(NAMES)-1)").replace('else 182','else 0')
                exec(src,u.__dict__)
            u.DATE=re.compile(r"\b(202[567]-\d\d-\d\d)\b")
            teams=u.parse_standings(soup)
            games=u.parse_schedule(u.download(prefix+"Schedule/"+id))
            past,future=u.validate(teams,games)
            if completed and future: raise ValueError("Historical season incomplete")
            for t in teams:t["name"]=names[t["i"]]
            return {"series":id,"teams":teams,"recentResults":past,"games":future,"source":u.BASE+prefix+"Schedule/"+id}
        except Exception as e:
            print(prefix,id,e)
    raise RuntimeError("Unable to validate series "+id)
def save(p,x):
    Path(p).write_text(json.dumps(x,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
if __name__=="__main__":
    save("data/north.json",get("21043",19))
    # Separate process is not required: generic functions already support both sizes.
    for id in ("18270","18271"):
        p=Path("data/history-"+id+".json")
        if not p.exists(): save(p,get(id,20,True))
