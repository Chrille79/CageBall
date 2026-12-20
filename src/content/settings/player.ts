import { defineSettings } from '../../core/settings/Settings';

/**
 * Everything that decides how a player feels. Starting values come from the Unity prototype.
 * The physics engine is a different one here, so they may need tuning again.
 */
export const playerSettings = defineSettings('player', 'Spelare', {
  size: {
    label: 'Spelarstorlek',
    description:
      'Hur stora alla spelare är. 1 = vanlig storlek, 1.3 = 30 % större. Allt som mäts mot kroppen följer med, som räckvidd, nickhöjd, tacklingar och målvaktens kast, så att det alltid stämmer med figuren. Värdena för dem i panelen gäller för storlek 1. Farten ändras inte.',
    min: 0.6,
    max: 2,
    default: 1,
  },
  walkSpeed: {
    label: 'Fart utan sprint',
    description: 'Hur fort spelaren springer utan sprint, i meter per sekund.',
    min: 2,
    max: 15,
    default: 8.5,
    step: 0.1,
  },
  sprintSpeed: {
    label: 'Fart med sprint',
    description: 'Hur fort spelaren springer med sprintknappen nedtryckt, i meter per sekund.',
    min: 3,
    max: 25,
    default: 11,
    step: 0.1,
  },
  sprintTime: {
    label: 'Sprintens längd',
    description:
      'Hur många sekunder spelaren orkar sprinta med full mätare. Sedan är det slut på kraften och spelaren springer vanligt.',
    min: 0.5,
    max: 15,
    default: 3,
    step: 0.1,
  },
  sprintRefillTime: {
    label: 'Vila tills full mätare',
    description:
      'Hur många sekunder det tar för en tom sprintmätare att fyllas helt igen när spelaren inte sprintar.',
    min: 0.5,
    max: 20,
    default: 6,
    step: 0.1,
  },
  sprintRefillDelay: {
    label: 'Paus innan mätaren fylls',
    description:
      'Hur länge spelaren måste sluta sprinta innan mätaren börjar fyllas igen, i sekunder.',
    min: 0,
    max: 3,
    default: 0.5,
  },
  sprintRestartLevel: {
    label: 'Kraft som behövs efter slut',
    description:
      'När mätaren har tagit slut måste den fyllas så här mycket innan spelaren kan sprinta igen. 0,3 = 30 procent. 0 = direkt.',
    min: 0,
    max: 1,
    default: 0.3,
  },
  acceleration: {
    label: 'Acceleration',
    description:
      'Hur snabbt spelaren kommer upp i fart och bromsar. Högt värde = kvick och ryckig, lågt värde = seg och glidande.',
    min: 5,
    max: 200,
    default: 60,
    step: 1,
  },
  turnSpeed: {
    label: 'Vändfart',
    description: 'Hur snabbt spelaren vänder sig, i grader per sekund.',
    min: 90,
    max: 2000,
    default: 900,
    step: 10,
  },
  ballCarrySpeedFactor: {
    label: 'Fart med boll',
    description:
      'Hur mycket långsammare spelaren blir med bollen. 1 = lika snabb, 0,5 = hälften så snabb.',
    min: 0.5,
    max: 1,
    default: 0.9,
  },
  controlRadius: {
    label: 'Räckvidd för att ta bollen',
    description: 'Hur nära bollen spelaren måste vara för att ta den, i meter.',
    min: 0.5,
    max: 3,
    default: 1.1,
  },
  holdDistance: {
    label: 'Bollens avstånd vid fötterna',
    description: 'Hur långt framför spelaren bollen ligger när spelaren har den, i meter.',
    min: 0.8,
    max: 2,
    default: 0.85,
  },
  ballPickupCooldown: {
    label: 'Väntetid innan bollen kan tas igen',
    description:
      'Hur länge spelaren måste vänta efter en pass, ett skott eller en tappad boll innan den kan ta bollen igen, i sekunder.',
    min: 0,
    max: 2,
    default: 0.35,
  },
  passSpeed: {
    label: 'Passkraft',
    description: 'Hur hård en pass är, i meter per sekund.',
    min: 5,
    max: 45,
    default: 18,
    step: 0.5,
  },
  passLift: {
    label: 'Passens höjd',
    description: 'Hur mycket uppåt en pass går, i grader. 0 = längs marken.',
    min: 0,
    max: 45,
    default: 5,
    step: 1,
  },
  passAimAngle: {
    label: 'Passningshjälp',
    description:
      'Om en lagkamrat finns inom så här många grader från hållet du pekar åt, låser och korrigerar passningen mot den. Håll in A (eller J) för markpassning, RB (eller I) för lyftpassning, rikta med spaken och släpp. 0 = ingen hjälp.',
    min: 0,
    max: 180,
    default: 65,
    step: 1,
  },
  passLead: {
    label: 'Passning i steget',
    description:
      'Hur mycket markpassningen läggs framför en lagkamrat som springer, så att den kommer i steget istället för bakom ryggen. 0 = rakt på där kompisen står, 1 = full framförhållning.',
    min: 0,
    max: 1,
    default: 0.7,
    step: 0.05,
  },
  loftedPassPeak: {
    label: 'Lyftpassning: höjd',
    description: 'Hur högt upp en lyftpassning går på vägen, i meter. Högre = längre tid i luften.',
    min: 1.5,
    max: 10,
    default: 4,
    step: 0.1,
  },
  loftedPassArrival: {
    label: 'Lyftpassning: höjd vid lagkamraten',
    description:
      'Hur högt bollen är när den når lagkamraten, i meter över fötterna. 1,7 = huvudhöjd, perfekt för en nick. 0,3 = ner mot fötterna.',
    min: 0.2,
    max: 3,
    default: 1.7,
  },
  loftedPassDistance: {
    label: 'Lyftpassning utan mottagare',
    description:
      'Hur långt en lyftpassning går när ingen lagkamrat finns åt det hållet, i meter.',
    min: 5,
    max: 40,
    default: 15,
    step: 0.5,
  },
  shotSpeed: {
    label: 'Skottkraft, snabbt tryck',
    description:
      'Hur hårt ett skott är när du bara trycker snabbt på skottknappen, i meter per sekund.',
    min: 10,
    max: 60,
    default: 32,
    step: 0.5,
  },
  fullShotSpeed: {
    label: 'Skottkraft, fulladdat',
    description:
      'Hur hårt ett skott är när du har hållit in skottknappen tills mätaren är full, i meter per sekund. Bollen har också en egen högsta fart i bollens inställningar, och den går aldrig fortare än så.',
    min: 10,
    max: 80,
    default: 45,
    step: 0.5,
  },
  shotChargeTime: {
    label: 'Tid att ladda skottet',
    description:
      'Hur länge du ska hålla in skottknappen för att skottet ska bli fulladdat, i sekunder. Släpp när du vill skjuta.',
    min: 0.1,
    max: 3,
    default: 0.8,
  },
  shotLift: {
    label: 'Skottets höjd',
    description: 'Hur mycket uppåt ett skott går, i grader. 0 = längs marken.',
    min: 0,
    max: 45,
    default: 12,
    step: 1,
  },
  shotAimAngle: {
    label: 'Skotthjälp, vinkel',
    description:
      'Hur många grader utanför stolparna skottet ändå dras in mot hörnet av målet. Siktar du ännu snedare (t.ex. för ett väggskott) går skottet fritt dit spaken pekar. 0 = helt manuellt.',
    min: 0,
    max: 60,
    default: 25,
    step: 1,
  },
  shotAimStrength: {
    label: 'Skotthjälp, styrka',
    description:
      'Hur mycket skottet korrigeras in mot mål när du siktar nära stolparna. 0 = ingen hjälp, 1 = full korrigering in i hörnet.',
    min: 0,
    max: 1,
    default: 0.9,
    step: 0.05,
  },
  tackleDistance: {
    label: 'Tacklingsavstånd',
    description: 'Hur långt spelaren kastar sig framåt i en tackling, i meter.',
    min: 1,
    max: 8,
    default: 3.5,
    step: 0.1,
  },
  tackleDuration: {
    label: 'Tacklingens längd',
    description: 'Hur länge en tackling pågår, i sekunder. Kortare tid = snabbare kast.',
    min: 0.1,
    max: 1,
    default: 0.25,
  },
  tackleCooldown: {
    label: 'Väntetid mellan tacklingar',
    description: 'Hur länge spelaren måste vänta mellan två tacklingar, i sekunder.',
    min: 0,
    max: 3,
    default: 0.8,
  },
  tackleHitRadius: {
    label: 'Tacklingens räckvidd',
    description:
      'Hur nära en motståndare måste vara för att träffas av tacklingen, i meter.',
    min: 0.5,
    max: 3,
    default: 1,
  },
  stunDuration: {
    label: 'Tid på marken',
    description: 'Hur länge en tacklad spelare ligger nere, i sekunder.',
    min: 0.1,
    max: 3,
    default: 0.9,
  },
  tackleKnockSpeed: {
    label: 'Bollens fart efter tackling',
    description:
      'Hur hårt bollen flyger iväg från en tacklad spelare, i meter per sekund.',
    min: 0,
    max: 25,
    default: 9,
    step: 0.5,
  },
});

/** How the goalkeeper throws themselves to save shots. */
export const keeperSettings = defineSettings('keeper', 'Målvakt', {
  diveDistance: {
    label: 'Kastets längd',
    description: 'Hur långt åt sidan målvakten kastar sig, i meter.',
    min: 0.5,
    max: 6,
    default: 1.8,
    step: 0.1,
  },
  diveDuration: {
    label: 'Kastets tid',
    description: 'Hur länge ett kast pågår, i sekunder. Kortare tid = snabbare målvakt.',
    min: 0.1,
    max: 1,
    default: 0.3,
  },
  diveCooldown: {
    label: 'Väntetid mellan kast',
    description: 'Hur länge målvakten måste vänta efter ett kast innan nästa, i sekunder.',
    min: 0,
    max: 3,
    default: 1,
  },
  saveReach: {
    label: 'Räckvidd i kastet',
    description: 'Hur nära bollen målvakten måste vara för att fånga den medan den kastar sig, i meter.',
    min: 0.5,
    max: 3,
    default: 1.3,
  },
  saveHeight: {
    label: 'Räddar upp till höjd',
    description:
      'Hur högt över gräset målvakten når en boll i kastet, i meter. Skott över den höjden går förbi.',
    min: 0.5,
    max: 4,
    default: 2.2,
  },
  saveBallSpeed: {
    label: 'Fart som räknas som räddning',
    description:
      'När målvakten fångar en boll som går fortare än så här, i meter per sekund, räknas det som en räddning och texten visas.',
    min: 1,
    max: 40,
    default: 10,
    step: 0.5,
  },
  faceBall: {
    label: 'Målvakten tittar på bollen',
    description:
      '1 = målvakten vänder sig alltid mot bollen och kliver i sidled längs målet. 0 = målvakten vänder sig dit den springer, precis som utespelarna.',
    min: 0,
    max: 1,
    default: 1,
    step: 1,
  },
});

/** Headers and bicycle kicks: how high the ball must come and how hard it goes away. */
export const highBallSettings = defineSettings('highBall', 'Nick och cykelspark', {
  headerMinHeight: {
    label: 'Nick: lägsta bollhöjd',
    description:
      'Hur högt bollen minst måste vara för att du ska kunna nicka den, i meter över fötterna. Lägre bollar tar spelaren med fötterna istället.',
    min: 0.5,
    max: 2.5,
    default: 1.1,
  },
  headerMaxHeight: {
    label: 'Nick: högsta bollhöjd',
    description: 'Hur högt bollen högst får vara för att du ska nå den med huvudet, i meter över fötterna.',
    min: 1,
    max: 4,
    default: 2.5,
  },
  headerReach: {
    label: 'Nick: räckvidd',
    description: 'Hur nära spelaren bollen måste vara för en nick, i meter längs marken.',
    min: 0.3,
    max: 3,
    default: 1.3,
  },
  headerBufferTime: {
    label: 'Nick: tryck i förväg',
    description:
      'Om du trycker på skott lite för tidigt, väntar nicken så här länge på bollen, i sekunder. Högre = lättare att träffa. 0 = du måste pricka exakt.',
    min: 0,
    max: 1,
    default: 0.3,
  },
  headerShotSpeed: {
    label: 'Nick: kraft mot mål',
    description: 'Hur hård en nick blir när du nickar med skottknappen, i meter per sekund.',
    min: 5,
    max: 45,
    default: 24,
    step: 0.5,
  },
  headerPassSpeed: {
    label: 'Nick: kraft i passning',
    description: 'Hur hård en nick blir när du nickar till en lagkamrat med passknappen, i meter per sekund.',
    min: 5,
    max: 40,
    default: 15,
    step: 0.5,
  },
  headerLift: {
    label: 'Nick: riktning upp eller ner',
    description:
      'Åt vilket håll nicken går i höjdled, i grader. Under 0 = ner mot gräset, över 0 = uppåt.',
    min: -30,
    max: 30,
    default: -4,
    step: 1,
  },
  bicycleMinHeight: {
    label: 'Cykelspark: lägsta bollhöjd',
    description:
      'Hur högt bollen minst måste vara för en cykelspark (X när bollen kommer högt), i meter över fötterna.',
    min: 0.5,
    max: 3,
    default: 1.3,
  },
  bicycleMaxHeight: {
    label: 'Cykelspark: högsta bollhöjd',
    description: 'Hur högt bollen högst får vara för en cykelspark, i meter över fötterna.',
    min: 1,
    max: 4,
    default: 2.6,
  },
  bicycleReach: {
    label: 'Cykelspark: räckvidd',
    description:
      'Hur nära spelaren bollen måste vara för en cykelspark, i meter längs marken. Lägre = svårare att lyckas.',
    min: 0.3,
    max: 3,
    default: 1.1,
  },
  bicycleSpeed: {
    label: 'Cykelspark: kraft',
    description: 'Hur hård en cykelspark blir, i meter per sekund.',
    min: 10,
    max: 60,
    default: 40,
    step: 0.5,
  },
  bicycleLift: {
    label: 'Cykelspark: riktning upp eller ner',
    description: 'Åt vilket håll cykelsparken går i höjdled, i grader. Under 0 = ner mot gräset.',
    min: -30,
    max: 30,
    default: -2,
    step: 1,
  },
  bicycleDuration: {
    label: 'Cykelspark: tid på marken',
    description:
      'Hur länge spelaren ligger kvar och reser sig efter en cykelspark, i sekunder. Under tiden kan spelaren inte göra något.',
    min: 0.3,
    max: 3,
    default: 1.2,
  },
});

/** How the stick on the gamepad is read. */
export const controlSettings = defineSettings('controls', 'Styrning', {
  stickDeadzone: {
    label: 'Dödzon på spaken',
    description:
      'Hur långt spaken måste röras innan spelaren börjar gå. Höj om spelaren rör sig av sig själv när du släpper spaken.',
    min: 0,
    max: 0.6,
    default: 0.2,
  },
  followTheBall: {
    label: 'Följ bollen',
    description:
      '1 = du tar automatiskt över den lagkamrat som får bollen. 0 = du byter bara spelare själv, med LB eller passknappen (Q eller J på tangentbordet).',
    min: 0,
    max: 1,
    default: 1,
    step: 1,
  },
  switchOnPass: {
    label: 'Byt till den du passar',
    description:
      '1 = när du passar till en lagkamrat blir du genast den spelaren, så att du kan springa och möta bollen. 0 = du byter först när bollen kommer fram.',
    min: 0,
    max: 1,
    default: 1,
    step: 1,
  },
  triggerPoint: {
    label: 'Tryck för sprint',
    description:
      'Hur långt avtryckaren måste tryckas in för att sprinten ska gå igång. 0,1 = minsta lilla tryck, 0,9 = nästan i botten.',
    min: 0.05,
    max: 0.95,
    default: 0.5,
    step: 0.05,
  },
});

/** How the character's animations are timed against what the player does. */
export const playerAnimationSettings = defineSettings('playerAnimation', 'Figurens rörelser', {
  speedSmoothTime: {
    label: 'Mjukhet mellan stå och springa',
    description:
      'Hur mjukt figuren byter mellan att stå och springa, i sekunder. Högre = mjukare men segare.',
    min: 0,
    max: 0.5,
    default: 0.08,
  },
  jogBlendSpeed: {
    label: 'Fart för fullt löpsteg',
    description:
      'Vid den här farten, i meter per sekund, springer figuren med fullt löpsteg. Under den blandas löpsteget med att stå still.',
    min: 1,
    max: 15,
    default: 5,
    step: 0.1,
  },
  sprintStepSpeed: {
    label: 'Stegtakt i sprint',
    description:
      'Hur fort benen går när spelaren sprintar. 1 = samma takt som vanlig löpning. Högre = snabbare steg, så att fötterna inte ser ut att glida.',
    min: 0.5,
    max: 2.5,
    default: 1,
    step: 0.05,
  },
  passFadeTime: {
    label: 'Pass: övergång',
    description: 'Hur snabbt figuren går över till passningsrörelsen, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  passStartOffset: {
    label: 'Pass: hoppa in i rörelsen',
    description:
      'Hur långt in i passningsrörelsen den börjar, i sekunder. Bollen sticker iväg direkt när du trycker, så hoppa över uppladdningen så att foten hinner med.',
    min: 0,
    max: 1,
    default: 0.15,
  },
  passPlaySpeed: {
    label: 'Pass: tempo',
    description: 'Hur fort passningsrörelsen spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.2,
    step: 0.05,
  },
  shootFadeTime: {
    label: 'Skott: övergång',
    description: 'Hur snabbt figuren går över till skottrörelsen, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  shootStartOffset: {
    label: 'Skott: hoppa in i rörelsen',
    description:
      'Hur långt in i skottrörelsen den börjar, i sekunder. Högre = foten träffar bollen tidigare.',
    min: 0,
    max: 1.5,
    default: 0.35,
  },
  shootPlaySpeed: {
    label: 'Skott: tempo',
    description: 'Hur fort skottrörelsen spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.3,
    step: 0.05,
  },
  kickExitPoint: {
    label: 'Pass och skott: lämna rörelsen',
    description:
      'Hur stor del av pass- och skottrörelsen som spelas innan figuren går tillbaka till att springa. 1 = hela rörelsen.',
    min: 0.3,
    max: 1,
    default: 0.75,
  },
  kickExitTime: {
    label: 'Pass och skott: övergång tillbaka',
    description: 'Hur snabbt figuren går tillbaka till att springa efter pass och skott, i sekunder.',
    min: 0,
    max: 1,
    default: 0.15,
  },
  tackleFadeTime: {
    label: 'Tackling: övergång',
    description: 'Hur snabbt figuren kastar sig in i tacklingen, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  tackleStartOffset: {
    label: 'Tackling: hoppa in i rörelsen',
    description: 'Hur långt in i tacklingsrörelsen den börjar, i sekunder.',
    min: 0,
    max: 1.5,
    default: 0.3,
  },
  tacklePlaySpeed: {
    label: 'Tackling: tempo',
    description: 'Hur fort tacklingsrörelsen spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.6,
    step: 0.05,
  },
  tackleRecoverTime: {
    label: 'Tackling: resa sig',
    description:
      'Hur snabbt figuren reser sig och börjar springa igen efter en tackling, i sekunder.',
    min: 0,
    max: 1,
    default: 0.3,
  },
  tackleVariant: {
    label: 'Tackling: variant',
    description:
      'Vilken tacklingsrörelse figuren gör. 0 = en slumpad varje gång. 1, 2 eller 3 = alltid samma, så att du kan jämföra dem. Alla tre landar på marken lika fort.',
    min: 0,
    max: 3,
    default: 0,
    step: 1,
  },
  stunFadeTime: {
    label: 'Bli tacklad: övergång',
    description: 'Hur snabbt figuren börjar ramla när den blir tacklad, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  stunPlaySpeed: {
    label: 'Bli tacklad: tempo',
    description: 'Hur fort fallet spelas upp. 1 = som det är inspelat.',
    min: 0.5,
    max: 3,
    default: 1.5,
    step: 0.05,
  },
  stunRecoverTime: {
    label: 'Bli tacklad: resa sig',
    description:
      'Hur snabbt figuren kommer upp på fötterna igen efter att ha blivit tacklad, i sekunder.',
    min: 0,
    max: 1,
    default: 0.35,
  },
  standUpStartOffset: {
    label: 'Resa sig: hoppa in i rörelsen',
    description:
      'Hur långt in i rörelsen där figuren reser sig från marken den börjar, i sekunder. Högre = kortare uppresning.',
    min: 0,
    max: 1.5,
    default: 0.4,
  },
  standUpPlaySpeed: {
    label: 'Resa sig: tempo',
    description:
      'Hur fort figuren reser sig efter en tackling. Uppresningen startas så att den är klar precis när spelaren får springa igen.',
    min: 0.5,
    max: 5,
    default: 3,
    step: 0.05,
  },
  standUpFadeTime: {
    label: 'Resa sig: övergång',
    description: 'Hur mjukt figuren går från att ligga till att börja resa sig, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.1,
  },
  headerLead: {
    label: 'Nick: hur tidigt rörelsen börjar',
    description:
      'Hur långt före själva träffen nickrörelsen börjar, i sekunder av rörelsen. Bollen far iväg direkt när du trycker, så ett litet värde gör att huvudet hinner med.',
    min: 0,
    max: 1,
    default: 0.1,
  },
  headerPlaySpeed: {
    label: 'Nick: tempo',
    description: 'Hur fort nickrörelsen spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.4,
    step: 0.05,
  },
  headerHoldTime: {
    label: 'Nick: tid innan springa igen',
    description:
      'Hur länge efter träffen nickrörelsen fortsätter innan figuren går tillbaka till att springa, i sekunder.',
    min: 0,
    max: 1.5,
    default: 0.3,
  },
  headerFadeTime: {
    label: 'Nick: övergång',
    description: 'Hur snabbt figuren går över till att nicka, och tillbaka efteråt, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.06,
  },
  bicycleLead: {
    label: 'Cykelspark: hur tidigt rörelsen börjar',
    description:
      'Hur långt före själva träffen cykelsparken börjar, i sekunder av rörelsen. Resten av rörelsen, uppresningen också, spelas så att den är klar när spelaren får springa igen.',
    min: 0,
    max: 0.85,
    default: 0.15,
  },
  bicycleFadeTime: {
    label: 'Cykelspark: övergång',
    description: 'Hur snabbt figuren kastar sig in i cykelsparken, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  bicycleRecoverTime: {
    label: 'Cykelspark: tillbaka till att springa',
    description: 'Hur mjukt figuren går över till att springa när den har rest sig, i sekunder.',
    min: 0,
    max: 1,
    default: 0.2,
  },
  diveFadeTime: {
    label: 'Målvaktens kast: övergång',
    description: 'Hur snabbt målvakten går över till att kasta sig, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.05,
  },
  diveStartOffset: {
    label: 'Målvaktens kast: hoppa in i rörelsen',
    description:
      'Hur långt in i kastet rörelsen börjar, i sekunder. Hoppa över uppladdningen så att målvakten flyger iväg direkt.',
    min: 0,
    max: 1.5,
    default: 0.55,
  },
  divePlaySpeed: {
    label: 'Målvaktens kast: tempo',
    description:
      'Hur fort kastet spelas upp. Högre = målvakten hinner ner på marken under den korta tiden kastet pågår.',
    min: 0.5,
    max: 5,
    default: 2.7,
    step: 0.05,
  },
  diveRecoverTime: {
    label: 'Målvaktens kast: resa sig',
    description: 'Hur snabbt målvakten kommer upp på fötterna igen efter ett kast, i sekunder.',
    min: 0,
    max: 1,
    default: 0.35,
  },
  catchFadeTime: {
    label: 'Målvaktens fångst: övergång',
    description:
      'Hur snabbt målvakten går över till att fånga när den tar ett skott stående, i sekunder.',
    min: 0,
    max: 0.5,
    default: 0.08,
  },
  catchPlaySpeed: {
    label: 'Målvaktens fångst: tempo',
    description: 'Hur fort fångströrelsen spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.3,
    step: 0.05,
  },
  catchExitTime: {
    label: 'Målvaktens fångst: övergång tillbaka',
    description: 'Hur snabbt målvakten går tillbaka till att stå och springa efter fångsten, i sekunder.',
    min: 0,
    max: 1,
    default: 0.2,
  },
  missFadeTime: {
    label: 'Insläppt mål: övergång',
    description:
      'Hur snabbt målvakten börjar deppa när motståndarna gör mål, i sekunder.',
    min: 0,
    max: 1,
    default: 0.15,
  },
  missPlaySpeed: {
    label: 'Insläppt mål: tempo',
    description: 'Hur fort målvaktens deppande rörelse spelas upp. 1 = som den är inspelad.',
    min: 0.5,
    max: 3,
    default: 1.2,
    step: 0.05,
  },
  missExitTime: {
    label: 'Insläppt mål: övergång tillbaka',
    description:
      'Hur snabbt målvakten går tillbaka till att stå och springa när rörelsen är slut eller när den börjar springa, i sekunder.',
    min: 0,
    max: 1,
    default: 0.3,
  },
});
