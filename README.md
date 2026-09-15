# Troja – sannolikhetsmodell

En Troja-centrerad simulator för Hockeyettan Södra 2026/27. Appen visar inte en
handgissad tabell utan simulerar den återstående serien och översätter utfallet
till sannolikheter, poängintervall och matchernas hävstång.

## Testa appen lokalt

Du behöver Python 3.11–3.13. Kör följande från projektets rot:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m streamlit run app.py
```

Öppna sedan [http://localhost:8501](http://localhost:8501). Välj **Simulator**
i sidomenyn och flytta ratingreglaget för att kontrollera att prognosen räknas om.
Första beräkningen kan ta några sekunder; därefter cachas varje scenario.

### Testa med Docker

Om du inte vill installera Python-paketen lokalt:

```bash
docker compose up --build
```

Öppna [http://localhost:8501](http://localhost:8501). Avsluta med `Ctrl+C` och
ta bort containern med `docker compose down`.

### Kör automatiska tester

När miljön är installerad kan både tester och syntaxkontroll köras med:

```bash
make test
```

Ett lyckat test ska avslutas med `4 passed`. Om kommandot `streamlit` inte hittas,
kontrollera att den virtuella miljön är aktiverad eller använd
`python -m streamlit run app.py`.

## Publicera projektet på GitHub

Det enklaste sättet är GitHub CLI. Du behöver bara göra två saker från den här
projektmappen.

### Endast webbläsare – ingen terminal

Om du måste göra allt via molnet/webben:

1. Gå till [github.com/new](https://github.com/new) och logga in.
2. Skriv `troja-simulator` under **Repository name**.
3. Välj **Public** och klicka på **Create repository**. Lägg inte till någon
   README, `.gitignore` eller licens i formuläret.
4. På den nya repositorysidan klickar du på länken **uploading an existing
   file**.
5. Ladda upp projektets filer och mappar och klicka på **Commit changes**.

Det publicerar källkoden utan lokal Bash. Se till att även mapparna `.github`
och `tests` kommer med. GitHub kan däremot inte starta Streamlit-appen direkt;
för en körbar webbplats följer du avsnittet om Streamlit Community Cloud nedan.

Om din molntjänst inte erbjuder en knapp för att ladda ned projektfilerna behöver
du först använda tjänstens **Download/Export**-funktion. GitHub kan bara ta emot
filer som webbläsaren har tillgång till.

### Var skriver jag kommandona?

Skriv dem i en **terminal**, inte i en Python-fil eller på GitHubs webbplats.

- **VS Code/Codex:** välj **Terminal → New Terminal** i menyn.
- **macOS:** öppna programmet **Terminal**.
- **Windows:** öppna **Git Bash** eller terminalen i VS Code.

Terminalen ska stå i projektmappen. I den här arbetsmiljön är sökvägen
`/workspace/Troja`. Kontrollera eller byt mapp med:

```bash
cd /workspace/Troja
pwd
```

Om `pwd` skriver `/workspace/Troja` är du på rätt plats. Kör sedan kommandona
nedan i samma terminal.

### 1. Logga in

```bash
gh auth login
```

Välj **GitHub.com**, sedan **HTTPS** och därefter **Login with a web browser**.
Terminalen visar en engångskod. Kopiera koden, tryck Enter och godkänn i
webbläsaren.

### 2. Skapa och ladda upp

```bash
git branch -M main
gh repo create troja-simulator --public --source=. --remote=origin --push
```

Klart. Terminalen visar länken till ditt nya repository. Vill du att endast du
ska kunna se det, byt `--public` mot `--private`.

Efter framtida ändringar laddar du upp dem med:

```bash
git add .
git commit -m "Beskriv vad du ändrade"
git push
```

Workflow-filen i `.github/workflows/test.yml` kör automatiskt testerna vid varje
push och pull request.

> GitHub visar källkoden men kör inte Streamlit-appen via GitHub Pages. För en
> publik webbadress kan repositoryt efter publiceringen anslutas till Streamlit
> Community Cloud och startfilen anges som `app.py`.

Appen levereras med en reproducerbar försäsongsmodell och ett komplett
dubbelmötes-schema. Alla siffror är modellskattningar och inte odds. Dataåtkomst
är medvetet separerad från simuleringsmotorn, så officiella resultat kan matas in
i `Game`-objekten utan att UI:t behöver ändras.

## Modell i korthet

- lagstyrka och osäkerhet uttrycks på en Elo-liknande skala,
- mål samplas med en Poissonmodell med hemmafördel,
- oavgjorda matcher avgörs i förlängning och ger 2/1 poäng,
- återstående grundserie simuleras vektoriserat,
- placering, poänggränser och scenarioeffekter härleds ur samma simulering.

> **Obs:** Försäsongens laglista och ratingar är demonstrationsdata. Appens
> sannolikheter är modellresultat, inte officiella prognoser eller spelodds.
