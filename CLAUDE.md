# CLAUDE.md – CageBall

## Om spelet

CageBall är ett lokalt soffspel i arkadstil: fotboll i en bur där bollen aldrig kan gå ur spel. 3 utespelare och målvakt per lag, upp till fyra personer med Xbox-kontroller. Spelet körs i webbläsaren och delas med en länk.

Planen ligger på en svävande plattform över en futuristisk stad på natten. Buren är ett synligt energifält med hexagonmönster som omsluter planen. Man ska ana fältet, och det ska glimma till ordentligt när bollen träffar det.

Projektet byggs av en pappa med Claude Code. Två söner (13 år och gymnasieålder) finslipar sedan: arenor, effekter, ljud, kamera och känsla. Allt som påverkar känslan ska därför gå att justera utan att röra koden.

## Referens: Unity-prototypen

Spelet har en fungerande prototyp i Unity i `D:\Repos\SoccerSlam`. Den är facit för hur spelet ska bete sig och kännas. Läs där innan du bygger något som redan finns:

* `Assets/Game/Core/`: ren C# utan Unity. Arenans form, målregler, poäng och AI. Översätts i stort sett rakt av.
* `Assets/Game/Core.Tests/`: testerna för Core. Översätts också, så att logiken bevisligen beter sig likadant.
* `Assets/Game/Runtime/`: hur boll, spelare, kamera, markering och pil fungerar, och vilka värden som går att justera.
* `Assets/Game/Content/Data/`: startvärden för alla inställningar.
* `Assets/Game/Content/VFX/Shaders/`: gräs, energifält, nät och ljuskäglor som handskriven shaderkod.
* `Assets/Game/Content/Characters/`: figuren och animationsklippen.
* `Docs/Concept/arena-concept.png`: konceptbilden av arenan.
* `CLAUDE.md`: den ursprungliga beskrivningen av stil och regler.

Ändra ingenting i Unity-repot härifrån.

## Grafisk stil

* Stiliserat med chunky, rundade former och mjuka avfasningar, inga konturlinjer.
* Planen: gräs i diskret rutmönster i två närliggande gröna nyanser, skarpa vita linjer.
* Sarg: låga väggar med självlysande paneler i orange och teal.
* Energifältet: genomskinlig barriär med hexagonceller och tunna glödande kanter. Diskret i vila, tydlig blixt och ljusringar vid träff.
* Målet: vit målram med nät. Ram och nät tonar mot genomskinligt nära kameran så att de inte skymmer.
* Ljus: varmt strålkastarljus på planen mot kall blå natt, bloom.
* Ingen publik syns.
* Omgivningen (stad, drönare, hologram) väntar tills spelet känns rätt.

## Teknik (beslutat)

Teknikvalet är avstämt med användaren och låst.

* TypeScript och Vite.
* Three.js med WebGPU-renderaren (`three/webgpu`), som själv faller tillbaka till WebGL 2 där WebGPU saknas.
* Rapier för fysik (paketet `@dimforge/rapier3d-compat`).
* Vitest för tester.
* Handkontroller via webbläsarens Gamepad API, tangentbord som reserv.
* Publicering som statisk sida, så att spelet går att dela med en länk.

Kommandon: `npm run dev` startar spelet lokalt, `npm test` kör testerna, `npm run build` typkontrollerar och bygger till `dist/`.

Nya figurer från Mixamo laddas ner som FBX Binary i T-pose och läggs som `public/characters/<namn>/model.fbx`. Krymp dem med `python tools/shrink-model.py public/characters/<namn>/model.fbx` (kräver Python och Pillow), annars blir länken tung att ladda.

Ljud klipps med `python tools/cut-sound.py <inspelning> public/sounds/<namn>.wav --start <sekund> --length <sekunder>` (kräver numpy och soundfile) och kopplas till händelser i `src/content/sounds.ts`. Varifrån varje ljud kommer står i `public/sounds/SOURCES.md`.

Publicering: varje push till `main` på GitHub (`Chrille79/CageBall`) kör testerna, bygger och lägger ut spelet på https://chrille79.github.io/CageBall/ via `.github/workflows/publish.yml`.

Core hålls rent på två sätt: `tsconfig.core.json` saknar webbläsarens typer, och `tests/architecture.test.ts` underkänner importer ut ur `src/core/`.

Lägg inte till eller byt paket utan att fråga först.

## Arkitektur – tre lager

1. Core (`src/core/`): ren TypeScript utan beroenden till renderare, fysikmotor eller webbläsare. Matchregler, poäng, matchtid, avspark, arenans form och AI-beslut. Deterministisk och seedbar där slump används. Testas med enhetstester.
2. Runtime (`src/runtime/`): tunn kod som kopplar Core till fysik, grafik, input, kamera, ljud och effekter. Så lite logik som möjligt här.
3. Innehåll (`public/` och `src/content/`): modeller, texturer, ljud, shaders och inställningsfiler.

## Regler

* All kod på engelska: namn, kommentarer, filnamn, mappnamn och commit-meddelanden. Undantag: beskrivningar av inställningar och text som syns för spelaren skrivs på svenska.
* Alla värden som påverkar spelkänslan ligger i inställningsfiler, aldrig hårdkodade: bollens studs och friktion, spelarnas fart och acceleration, skottkraft, passkraft, tacklingsavstånd, kameraavstånd och vinkel, matchlängd.
* Varje inställning har en beskrivning på svenska som en 13-åring förstår, och ett rimligt lägsta och högsta värde. Inställningarna ska gå att ändra i en panel medan spelet körs, och gå att spara.
* Händelser för allt som ska kunna få effekter: mål, skott, pass, tackling, bollstuds mot energifältet, avspark, halvtid, slutsignal. Ljud, kameraskak och ljus kopplas in på händelserna utan att röra spellogiken.
* Lag, arenor och spelartyper är data. Ett nytt lag ska kunna skapas utan ny kod.
* Spelet heter CageBall. Ordet "neon" ska inte användas i namn på spelet, lägen eller lag.

## Verifiering innan ett steg räknas som klart

* Bygget går igenom utan fel, och webbläsarens konsol har inga fel eller varningar från vår kod.
* Alla tester för Core passerar.
* Det som steget gäller går att prova i webbläsaren, och användaren har fått en kort beskrivning av hur.
* Små, fokuserade commits med tydliga meddelanden. Ett steg i taget.

## Färdplan

1. Projektgrund: teknikval avstämt, mappstruktur, bygge, ett första test som passerar och en tom sida som startar.
2. Core och testerna översatta från Unity-prototypen.
3. Arena, boll och kamera: plan, sarg, energifält som kollision och grafik, bollfysik och matchkamera med två vyer och svep emellan.
4. En spelare med handkontroll: rörelse, sprint, pass, skott och tackling, med figuren och animationerna.
5. Lag, AI och mål: 4 mot 4, spelarbyte, ring runt aktiv spelare, pil när spelaren är utanför bild, poäng och avspark.
6. Publicering, så att det finns en länk att skicka.
7. Det som prototypen saknar: flera handkontroller med lagval, matchtid och slutsignal, målvaktsräddningar.

Fysiken blir en annan motor än i prototypen. Samma siffror ger inte samma känsla, så boll och spelare behöver trimmas om mot prototypen.
