# Trojaflow

Både översikten och fördjupningen visar den självkorrigerande prognosen för IF Troja-Ljungby. Med projektets sparade data kan du starta webbplatsen från projektroten.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

Öppna [startsidan](http://127.0.0.1:3000/) eller [historiska prognosfel](http://127.0.0.1:3000/fordjupning.html#prognosfel). Lokalt används filerna i `data/`. På GitHub Pages hämtas data från `main`. Webbplatsens filer finns också i `docs/`. Testerna kontrollerar att kopiorna är identiska.

## Kör testerna

Använd Node 22 eller senare och Python 3.12. Dessa kontroller och beräkningen nedan använder standardbiblioteken.

```sh
node --test tests/*.test.cjs
python3 scripts/poll_due.py --self-test
```

## Beräkna prognosen

`node scripts/feedback.cjs` uppdaterar `data/feedback.json` med senaste simulering, korrigeringar, prognoshistorik, matcharkiv och felmått. Körningen skriver nya tidsstämplade prognoser för kommande matcher. Använd en separat kopia av datakatalogen vid experiment.

1. Anfall och försvar skattas från mål under ordinarie tid med justering för motstånd och hemmafördel. Matchvikten halveras efter 90 dagar.
2. Förväntad poäng är tre gånger sannolikheten för tre poäng, plus två gånger sannolikheten för två poäng, plus sannolikheten för en poäng. Efter speldagen uppdateras varje lags korrigering med 0,01 gånger skillnaden mellan tagna och väntade poäng. Äldre fel får halva vikten efter sex nya matcher med prognos. Korrigeringen i logaritmerad måltakt begränsas till ±0,10. Dessa parametrar är antaganden.
3. Skillnaden mellan lagens korrigeringar höjer den ena måltakten och sänker den andra. Justeringen tonas ned med avståndet till matchdagen. Tabellen behåller alla intjänade poäng.
4. `engine.js` simulerar 20 000 grundserier och används även när en besökare låser matchutfall. Avancemang uppskattas separat med 50 000 simuleringar över båda serierna. Sällsynta utfall har stor relativ osäkerhet.

## Tolka felen

Historiska testprognoser räknas fram en speldag i taget med minst fem verifierade tidigare matcher för båda lagen. De använder skattade måltakter på matchdagen. Säsongssimuleringen inkluderar dessutom osäkerhet i styrkan. Testresultatet är därför en uppskattning av modellens kvalitet.

Matcharkivet sparar den senaste prognosen före nedsläpp i svensk tid. Bara prognoser med samma lag, datum, starttid och modellversion får ett utfall. Vid korrigerade resultat beräknas felen på nytt. En giltig sparad prognos ersätter rekonstruktionen vid inlärning. Historiska tester och sparade förhandsprognoser redovisas separat. Slutpoäng och slutplacering utvärderas först när alla 380 matcher är spelade.

GitHub Actions uppdaterar prognosen vid nya resultat. `scripts/analytics.cjs` och `scripts/model-research.cjs` fortsätter att följa andra modeller i bakgrunden. De används för utvärdering och kan inte väljas på webbplatsen.
