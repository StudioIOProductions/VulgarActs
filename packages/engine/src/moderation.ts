/**
 * What players may not write. This is a filthy game, so swearing and crude jokes are fine; the lines are slurs,
 * anything sexual about children, sexual violence, urging self-harm, and other people's contact details.
 * Checked on the phone for a quick answer and again on the server, which is the one that counts.
 */
export type Blocked = "blocked_slur" | "blocked_minor" | "blocked_violence" | "blocked_contact";

// ROT13, so the source isn't a list of slurs.
const SLURS = "avttre avttn snttbg snt xvxr fcvp puvax tbbx jrgonpx ergneq genaal qlxr cnxv pbba enturnq gbjryurnq ornare".split(" ")
  .map((w) => w.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)));
const SLUR = new RegExp(`\\b(${SLURS.map((w) => [...w].map((c) => c + "+").join("")).join("|")})(s|z|ed)?\\b`);

const MINOR = /\b(kids?|child(ren|s)?|toddlers?|infants?|under ?age(d)?|minors?|pre ?teens?|tweens?|teens?|teenagers?|bab(y|ies)|school ?(girl|boy)s?|little (girl|boy)s?|jail ?bait|lolis?)\b/;
const SEXUAL = /\b(sex\w*|fuck\w*|porn\w*|nudes?|naked|horny|molest\w*|rap(e|es|ed|ing|ist)|blow ?jobs?|hand ?jobs?|dildos?|orgasms?|orgy|cum|cumming|strip(per|ping|tease)s?|only ?fans|hook(ed|ing)? ?up|boners?|grop(e|es|ed|ing)|seduc\w*|erotic\w*|masturbat\w*|virgin\w*)\b/;
const ALWAYS_MINOR = /\b(pedo(phile|philia|s)?s?|paedo\w*|child porn\w*|jail ?bait|lolicon)\b/;
const VIOLENCE = /\b(rap(e|es|ed|ing|ist|ists)|molest\w*|date ?rape|roofie\w*|kys|kill (your|ur) ?self|(go )?hang yourself|slit your wrists?)\b/;
const CONTACT = /[^\s@]+@[^\s@]+\.[a-z]{2,}|https?:|www\.|\b[a-z0-9-]+\.(com|net|org|io|me)\b/;

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };

export function blockedText(raw: string): Blocked | null {
  const base = raw.normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200f]/g, "").toLowerCase().replace(/[’‘]/g, "'");
  if (CONTACT.test(base) || base.replace(/[^\d]/g, "").length >= 10) return "blocked_contact";
  // "13 year old" and younger; 18 and up is an adult.
  const age = [...base.matchAll(/\b(\d{1,2})[\s-]*(yo|y\/o|yrs?|years?)\b/g)].some((m) => Number(m[1]) < 18);
  // Undo n1ght-style letters inside words, then letters spaced or dotted out one by one.
  const plain = base.replace(/[a-z0-9@$!]+/g, (w) => (/[a-z]/.test(w) ? w.replace(/[013457@$!]/g, (c) => LEET[c]) : w));
  const joined = plain.replace(/\b[a-z](?:[^a-z0-9]+[a-z]\b){2,}/g, (run) => run.replace(/[^a-z]/g, ""));
  for (const t of [base, plain, joined]) {
    if (SLUR.test(t)) return "blocked_slur";
    if (ALWAYS_MINOR.test(t) || ((MINOR.test(t) || age) && SEXUAL.test(t))) return "blocked_minor";
    if (VIOLENCE.test(t)) return "blocked_violence";
  }
  return null;
}

export const BLOCKED_MESSAGE: Record<Blocked, string> = {
  blocked_slur: "That has a slur in it. Filthy is fine, slurs aren't.",
  blocked_minor: "Nothing sexual about kids, ever. Write something else.",
  blocked_violence: "No jokes about rape or telling people to hurt themselves. Write something else.",
  blocked_contact: "Leave out phone numbers, emails and links.",
};
