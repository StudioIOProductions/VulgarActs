/**
 * What a card is about, so a deal can be spread out: no two boob cards in one hand, no bowl full of dinosaurs.
 * Worked out from the wording, so new decks and players' saved cards are covered without tagging by hand.
 * Themes only steer the deal; a missed or extra tag never blocks a card.
 */
const THEMES: [theme: string, words: RegExp][] = [
  ["farts", /\bfart|sharted|crop ?dust|queef/],
  ["toilet", /\bpoo(p|ps)\b|shit|turd|dingleberr|diarrhea|colostomy|fecal|squirts|suppositor|enema|toilet|\bstall\b|urinal|\bpee(ing)?\b|piss|golden shower|colonoscopy|downton abbey brown|ball pit/],
  ["penis", /dick(s|cheese)?\b|penis|\bcock\b|boner|foreskin|weiner|condom|ballsac|scrotum|hairless balls|testicle|deez nuts|circumcision|vasectomy|chode|jock strap|banana hammock|dildo|flagpole|strap-on|am i hard|in your pants|jerking|handjob|hand job|blowjob|sucks? a bag|viagra/],
  ["boobs", /\bboob|nipple|nip-slip|nurple|\bbra\b|breast|\bteats?\b|areola/],
  ["vagina", /vagina|vag-|pussy|vajazz|camel toe|moose knuckle|pap smear|tampon|maxi(mum)? pad|aunt flow|cunnilingus|lady juice|roast beef|douche|beaver|skin flute|clams|carpet muncher|victoria.s secretion/],
  ["pubes", /\bpub(e|es|ic)\b|merkin|manscap/],
  ["butt", /\bbutt|\bass\b|asshole|\banal\b|anus|rect(al|um)|\bbums?\b|booty|prostate|butthole|\bgum for your\b|glory hole|taint/],
  ["semen", /\bcum\b|cum-|semen|sperm|\bloads\b|squirting|facial/],
  ["grandparents", /grand(ma|pa)|nursing home|old lady/],
  ["family", /\bparents|mother-in-law|stepdad|\bdads?\b|\bmommy\b/],
  ["babies", /\bbab(y|ies)\b|\bbirth(ing)?\b|pregnan|preggo|placenta|vasectomy|delayed puberty/],
  ["stripping", /\bstrip(per|ping|tease)?\b|pole danc|naked|nudes?\b|onlyfans|g-string/],
  ["dinosaurs", /t-rex|tyrannosaurus|veloci/],
  ["teeth", /\bteeth\b|\btooth\b|dentist|denture|\bdental|root canal/],
  ["birds", /\bbirds?\b|chicken|turkey|\bduck\b/],
  ["bears", /\bbears?\b/],
  ["cats and dogs", /\bcats?\b(?! bifocals)|\bdogs?\b|\bdog's\b|\bpug\b/],
  ["monkeys", /monkey|gorilla/],
  ["ghosts", /ghost/],
  ["corpses", /morgue|dead body|eulogy|skull|coroner|cannibal|human skin|mummy|\bskin (trenchcoat|rug)|ashes|human sandwich/],
  ["feet", /\btoes?\b|toenail|\bfoot\b|\bfeet\b/],
  ["herpes", /herpes|chlamydia|cold sore|sexually transmitted/],
  ["churning butter", /churning/],
  ["facebook", /facebook/],
  ["eyes", /\beyes\b|peepers/],
  ["meat", /\bmeat\b|sausage|loins|cannibal/],
  ["human parts", /\bhuman\b/],
  ["drag", /drag queen/],
  ["group sex", /orgy|throuple|swingers/],
  ["fuck", /fuck/],
  ["candles", /candles?\b/],
];
/** "Hot dog", "corn dog" and friends aren't dogs; "Camel toe" isn't a foot. */
const NOT = /\b(hot|corn|veggie) dogs?\b|catfish|dogs? ball/;

export function themesOf(text: string): string[] {
  const t = text.toLowerCase().replace(/[’‘]/g, "'");
  return THEMES.filter(([name, words]) => words.test(name === "cats and dogs" ? t.replace(NOT, "") : name === "feet" ? t.replace("camel toe", "") : t)).map(([name]) => name);
}
