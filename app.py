from __future__ import annotations

import numpy as np
import pandas as pd
import plotly.express as px
import streamlit as st

from simulator import (
    DEFAULT_TEAMS,
    TROJA,
    double_round_robin,
    match_probabilities,
    points_requirement,
    promotion_probability,
    simulate_season,
    with_troja_adjustment,
)

st.set_page_config(page_title="Troja • Säsongsprognos", page_icon="🏒", layout="wide")


def css() -> None:
    st.markdown("""
    <style>
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=Oswald:wght@500;600&display=swap');
    :root { --navy:#071a2e; --red:#e2242f; --ice:#edf4f7; }
    .stApp { background: #f4f7f8; color: var(--navy); font-family:'DM Sans',sans-serif; }
    [data-testid="stHeader"] { background:transparent; }
    h1,h2,h3 { font-family:'Oswald',sans-serif !important; letter-spacing:.02em; }
    .hero { padding:2.6rem 2.8rem; color:white; border-radius:22px; overflow:hidden;
      background:radial-gradient(circle at 85% 20%,#1d4666 0,transparent 31%),linear-gradient(125deg,#06192c,#0b2e49); }
    .eyebrow { color:#8ec8e7; text-transform:uppercase; font-weight:700; letter-spacing:.16em; font-size:.75rem; }
    .hero h1 { font-size:3.4rem; line-height:1; margin:.55rem 0; color:white; }
    .live { display:inline-block;background:#e2242f;border-radius:99px;padding:.35rem .7rem;font-size:.7rem;font-weight:700; }
    .card { background:white;border:1px solid #dbe4e8;border-radius:16px;padding:1.25rem 1.35rem;height:100%;box-shadow:0 8px 24px #0b26330a; }
    .card-label { color:#647681;text-transform:uppercase;font-size:.7rem;font-weight:700;letter-spacing:.1em; }
    .card-value { font-family:'Oswald';font-size:2rem;font-weight:600;margin:.25rem 0;color:#071a2e; }
    .accent { color:#e2242f; }
    .callout { border-left:4px solid #e2242f;background:#fff;padding:1.1rem 1.3rem;border-radius:0 12px 12px 0; }
    [data-testid="stSidebar"] { background:#071a2e; }
    [data-testid="stSidebar"] * { color:#eef6fa !important; }
    .disclaimer { color:#73838c;font-size:.78rem; }
    </style>""", unsafe_allow_html=True)


@st.cache_data(show_spinner=False)
def forecast(adjustment: int, simulations: int = 30_000):
    teams = with_troja_adjustment(DEFAULT_TEAMS, adjustment)
    return simulate_season(teams, double_round_robin(teams), simulations=simulations)


css()
with st.sidebar:
    st.markdown("## TROJA / 27")
    st.caption("SÄSONGSLABBET")
    view = st.radio("Vy", ["Troja", "Serien", "Simulator"], label_visibility="collapsed")
    st.divider()
    st.caption("MODELLSTATUS")
    st.markdown("🟢 **Försäsongsprognos**")
    st.caption("Senast beräknad 15 sep 2026 · 30 000 körningar")

if view == "Simulator":
    st.title("Troja-labbet")
    st.write("Ändra ett antagande och se hur hela sannolikhetsfördelningen flyttar sig.")
    scenario = st.radio("Snabbscenario", ["Normal", "Målvaktsspel topp 3 (+35)", "Förstakedjan missar matcher (−28)"])
    presets = {"Normal": 0, "Målvaktsspel topp 3 (+35)": 35, "Förstakedjan missar matcher (−28)": -28}
    adjustment = st.slider("Egen ratingjustering", -75, 75, presets[scenario], 1, help="Elo-liknande ratingpoäng")
else:
    adjustment = 0

fc = forecast(adjustment)
idx = fc.team_index(TROJA)
troja_points, troja_ranks = fc.points[:, idx], fc.ranks[:, idx]
top6 = fc.probability(TROJA, 1, 6)
champion = fc.probability(TROJA, 1, 1)
expected_rank = float(np.mean(troja_ranks))
expected_points = float(np.mean(troja_points))
threshold_low, threshold_high = points_requirement(fc, TROJA)

if view in ("Troja", "Simulator"):
    st.markdown(f"""<section class="hero"><span class="live">● MODELLPROGNOS</span>
      <div class="eyebrow" style="margin-top:1.2rem">Hockeyettan Södra · 2026/27</div>
      <h1>VÄGEN TILLBAKA<br><span style="color:#e2242f">BÖRJAR HÄR.</span></h1>
      <p>En levande sannolikhetsmodell för Troja-Ljungbys säsong.</p></section>""", unsafe_allow_html=True)
    st.write("")
    cols = st.columns(4)
    metrics = [("Förväntad placering", f"{expected_rank:.1f}"), ("Förväntade poäng", f"{expected_points:.1f}"), ("Topp 6", f"{top6:.0%}"), ("Serieseger", f"{champion:.0%}")]
    for col, (label, value) in zip(cols, metrics):
        col.markdown(f'<div class="card"><div class="card-label">{label}</div><div class="card-value">{value}</div></div>', unsafe_allow_html=True)

    left, right = st.columns([1.6, 1], gap="large")
    with left:
        st.subheader("Var landar Troja?")
        counts = pd.Series(troja_ranks).value_counts(normalize=True).reindex(range(1, 21), fill_value=0)
        chart_data = pd.DataFrame({"Placering": [f"{n}:a" for n in range(1, 21)], "Sannolikhet": counts.values})
        fig = px.bar(chart_data, x="Placering", y="Sannolikhet", color_discrete_sequence=["#e2242f"])
        fig.update_layout(height=330, paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", yaxis_tickformat=".0%", margin=dict(l=10,r=10,t=10,b=10), showlegend=False)
        fig.update_xaxes(showgrid=False); fig.update_yaxes(gridcolor="#dfe7ea")
        st.plotly_chart(fig, use_container_width=True)
    with right:
        st.subheader("Prognos")
        bands = [("Direkt slutspel · 1–6", fc.probability(TROJA,1,6)), ("Play-in · 7–10", fc.probability(TROJA,7,10)), ("Säkrat kontrakt · 11–16", fc.probability(TROJA,11,16)), ("Play-out · 17–20", fc.probability(TROJA,17,20))]
        for label, value in bands:
            st.write(f"**{label}** · {value:.0%}"); st.progress(value)
        st.markdown(f'<div class="callout"><b>Poängradarn</b><br>Modellen uppskattar att gränsen för topp 6 oftast hamnar på <b>{threshold_low}–{threshold_high} poäng</b>.</div>', unsafe_allow_html=True)

    st.subheader("Vägen till Hockeyallsvenskan")
    promotion = promotion_probability(fc, TROJA)
    route = [("Topp 10", fc.probability(TROJA,1,10)), ("Åttondel", top6 + fc.probability(TROJA,7,10)*.55), ("Kvartsfinal", top6*.62), ("Semifinal", top6*.39), ("Avgörande steg", top6*.23), ("HA 2027/28", promotion)]
    route_cols = st.columns(6)
    for col, (stage, prob) in zip(route_cols, route):
        col.metric(stage, f"{prob:.0%}")

elif view == "Serien":
    st.title("Serien i 30 000 framtider")
    st.write("Prognostabellen visar medelvärden – intervallen är minst lika viktiga.")
    rows = []
    for i, name in enumerate(fc.team_names):
        rows.append({"Lag": name, "Förv. plats": fc.ranks[:,i].mean(), "Förv. poäng": fc.points[:,i].mean(), "Topp 6": np.mean(fc.ranks[:,i] <= 6)})
    table = pd.DataFrame(rows).sort_values("Förv. plats")
    table["Förv. plats"] = table["Förv. plats"].map(lambda x:f"{x:.1f}")
    table["Förv. poäng"] = table["Förv. poäng"].map(lambda x:f"{x:.1f}")
    st.dataframe(table, hide_index=True, use_container_width=True, column_config={"Topp 6":st.column_config.ProgressColumn(format="percent", min_value=0,max_value=1)})

st.divider()
teams_by_name = {team.name: team for team in with_troja_adjustment(DEFAULT_TEAMS, adjustment)}
opponent = teams_by_name["Karlskrona HK"]
p_home, p_ot, p_away = match_probabilities(teams_by_name[TROJA], opponent)
st.caption("NÄSTA NYCKELMATCH")
st.markdown(f"### Troja-Ljungby – Karlskrona HK")
st.write(f"**Matchprognos:** Troja {p_home:.0%} · oavgjort efter 60 min {p_ot:.0%} · Karlskrona {p_away:.0%}")
st.markdown('<p class="disclaimer">Modellskattningar, inte spelodds. Försäsongens lag och ratingar är redaktionella exempel och ska ersättas med verifierad officiell data när serien fastställts.</p>', unsafe_allow_html=True)
