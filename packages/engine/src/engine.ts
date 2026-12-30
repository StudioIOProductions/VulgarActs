/**
 * Vulgar Acts rules engine.
 *
 * Pure functions over GameState. Nothing here touches a screen or a socket.
 * Every exported function returns a NEW state and never mutates its input,
 * so the server can keep history and the tests can compare before/after.
 * Anything time- or chance-dependent takes a Ctx {now, random}.
 */
import { blockedText } from "./moderation";
import {
  BowlCard, Ctx, DeckCard, GameState, Player, RuleError, Settings, Team, Turn, DEFAULT_SETTINGS, PickedCard, Access, HouseDeck,
} from "./types";

export const ROUNDS = [
  { n: 1, name: "Say Anything", rule: "Say anything you like. Not a word that's on the card." },
  { n: 2, name: "One Word", rule: "Say exactly one word. Then act it out." },
  { n: 3, name: "Act Only", rule: "No sound at all. Mime it." },
] as const;

export const HAND_SIZE = 6;
export const CUSTOM_MAX_CHARS = 40;
export const MIN_PLAYERS: Record<Settings["mode"], number> = { teams: 4, ffa: 3 };
export const MAX_PLAYERS = 16;
export const GIVER_PAUSE_MS = 15_000;
export const TEAM_NAMES = ["Red Team", "Yellow Team"] as const;

/* ---------- helpers ---------- */

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function shuffle<T>(arr: readonly T[], random: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Four-letter room code with no vowels, so it never spells a word. */
export function makeRoomCode(random: () => number = Math.random): string {
  const letters = "BCDFGHJKLMNPQRSTVWXZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += letters[Math.floor(random() * letters.length)];
  return code;
}

export const playerList = (s: GameState): Player[] =>
  Object.values(s.players).sort((a, b) => a.joined - b.joined);

export const activePlayers = (s: GameState): Player[] =>
  playerList(s).filter((p) => p.locked || p.lateJoiner);

export const teamOf = (s: GameState, pid: string): 0 | 1 | null => {
  if (!s.teams) return null;
  if (s.teams[0].members.includes(pid)) return 0;
  if (s.teams[1].members.includes(pid)) return 1;
  return null;
};

const requirePhase = (s: GameState, ...phases: GameState["phase"][]) => {
  if (!phases.includes(s.phase)) throw new RuleError("wrong_phase", `expected ${phases.join("/")}, got ${s.phase}`);
};

/* ---------- lobby ---------- */

export function createGame(code: string, hostId: string, settings: Partial<Settings> = {}): GameState {
  return {
    code,
    phase: "lobby",
    host: hostId,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    players: {},
    cards: [],
    spare: [],
    bowl: [],
    pool: [],
    round: 0,
    teams: null,
    turnTeam: 0,
    turnsGiven: [0, 0],
    order: [],
    orderIdx: 0,
    pts: {},
    given: {},
    turn: null,
    suddenDeathWinner: null,
  };
}

export function updateSettings(s: GameState, patch: Partial<Settings>): GameState {
  requirePhase(s, "lobby");
  const next = clone(s);
  next.settings = { ...next.settings, ...patch };
  if (next.settings.decks.length === 0) throw new RuleError("no_decks");
  const ok = roomAccess(next).decks;
  const locked = next.settings.decks.find((d) => !ok.includes(d));
  if (locked) throw new RuleError("deck_locked", locked);
  return next;
}

/** What the room can play: the Starter for everyone, plus whatever anyone present owns ("bring a deck"). */
export function roomAccess(s: GameState): Access {
  const decks = new Set<string>(["starter"]);
  let starterFull = false;
  for (const p of Object.values(s.players)) {
    for (const d of p.brings?.decks ?? []) decks.add(d);
    if (p.brings?.starterFull) starterFull = true;
  }
  for (const h of s.house ?? []) decks.add(houseKey(h.id));
  return { decks: [...decks], starterFull };
}

/* ---------- saved custom decks ---------- */

export const HOUSE_MAX_CARDS = 200;
const HOUSE_MAX_IN_ROOM = 8;
export const houseKey = (id: string) => `house:${id}`;
export const isHouse = (deck: string | null | undefined) => !!deck && deck.startsWith("house:");

/** Tidy a name and card list from outside; null if nothing usable is left. */
export function cleanHouse(raw: unknown): { name: string; cards: string[] } | null {
  const r = raw as { name?: unknown; cards?: unknown } | null;
  if (!r || typeof r.name !== "string" || !Array.isArray(r.cards)) return null;
  const name = r.name.trim().slice(0, 24);
  const seen = new Set<string>();
  const cards: string[] = [];
  for (const c of r.cards) {
    if (typeof c !== "string") continue;
    const t = c.trim().slice(0, CUSTOM_MAX_CHARS);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    cards.push(t);
    if (cards.length === HOUSE_MAX_CARDS) break;
  }
  return name && cards.length ? { name, cards } : null;
}

/** A player puts one of their saved decks in play for this room. */
export function bringHouse(s: GameState, pid: string, raw: { id?: unknown; name?: unknown; cards?: unknown }): GameState {
  requirePhase(s, "lobby");
  if (!s.players[pid]) throw new RuleError("no_such_player");
  const d = cleanHouse(raw);
  if (!d || typeof raw.id !== "string" || !/^[0-9a-f-]{1,40}$/.test(raw.id)) throw new RuleError("bad_house_deck");
  d.cards = d.cards.filter((c) => !blockedText(c));
  if (!d.cards.length || blockedText(d.name)) throw new RuleError("bad_house_deck");
  const id = raw.id;
  const others = (s.house ?? []).filter((h) => h.id !== id);
  if (others.length >= HOUSE_MAX_IN_ROOM) throw new RuleError("too_many_house_decks");
  const next = clone(s);
  next.house = [...others, { id, by: pid, ...d }];
  if (!next.settings.decks.includes(houseKey(id))) next.settings.decks.push(houseKey(id));
  return next;
}

export function dropHouse(s: GameState, pid: string, id: string): GameState {
  requirePhase(s, "lobby");
  const h = (s.house ?? []).find((x) => x.id === id);
  if (!h) return s;
  if (h.by !== pid) throw new RuleError("not_your_deck");
  const next = clone(s);
  next.house = next.house!.filter((x) => x.id !== id);
  pruneDecks(next);
  return next;
}

/** The saved cards in the room, in the shape `deal` wants. */
export const houseCards = (s: GameState): DeckCard[] =>
  (s.house ?? []).flatMap((h) => h.cards.map((text, i) => ({ id: `${houseKey(h.id)}:${i}`, text, deck: houseKey(h.id) })));

/** Drop any chosen deck the room no longer has access to (someone with the deck left, say). */
function pruneDecks(s: GameState): void {
  const ok = roomAccess(s).decks;
  const kept = s.settings.decks.filter((d) => ok.includes(d));
  s.settings.decks = kept.length ? kept : ["starter"];
}

export const AVATAR_COUNT = 16;

export function join(s: GameState, pid: string, name: string, ctx: Ctx, avatar = 0, brings?: Access, acct?: string): GameState {
  const trimmed = name.trim().slice(0, 14);
  if (!trimmed) throw new RuleError("empty_name");
  // One of each character per room. If someone beat you to it (or you come back to find it gone) you get a free one.
  const taken = new Set(Object.values(s.players).filter((p) => p.id !== pid).map((p) => p.avatar));
  const wish = Number.isInteger(avatar) && avatar >= 0 && avatar < AVATAR_COUNT ? avatar : 0;
  const mine = s.players[pid]?.avatar;
  const av = !taken.has(wish) ? wish : mine !== undefined && !taken.has(mine) ? mine : Array.from({ length: AVATAR_COUNT }, (_, i) => i).find((i) => !taken.has(i)) ?? wish;
  const next = clone(s);
  if (next.players[pid]) {
    next.players[pid].name = trimmed;
    next.players[pid].avatar = av;
    next.players[pid].connected = true;
    if (brings) next.players[pid].brings = brings;
    if (acct) next.players[pid].acct = acct;
    giveBack(next, pid);
    tvHost(next, pid);
    if (next.phase === "lobby") pruneDecks(next);
    return next;
  }
  if ((s.blocked ?? []).some((b) => b.pid === pid || (!!acct && b.acct === acct))) throw new RuleError("blocked_from_room");
  const bad = blockedText(trimmed);
  if (bad) throw new RuleError(bad);
  if (Object.keys(next.players).length >= MAX_PLAYERS) throw new RuleError("room_full");
  if (pid === s.host) delete next.hostLeft; // the host left and came back before anyone took over
  const late = s.phase !== "lobby";
  next.players[pid] = {
    id: pid, name: trimmed, avatar: av, joined: ctx.now, connected: true, hand: [], swaps: 0,
    locked: false, picks: [], lateJoiner: late, ...(brings ? { brings } : {}), ...(acct ? { acct } : {}),
  };
  tvHost(next, pid);
  if (late && next.teams) {
    // Late joiner: smaller team, guesser only this game.
    const t = next.teams[0].members.length <= next.teams[1].members.length ? 0 : 1;
    next.teams[t].members.push(pid);
  }
  if (late && s.settings.mode === "ffa") {
    next.order.push(pid);
    next.pts[pid] = 0;
  }
  return next;
}

/** The seat a returning player should get: their own, or the one they left when they come back signed in from another browser or the app. */
export function seatFor(s: GameState, pid: string, name: string, acct?: string): string {
  if (s.players[pid] || !acct) return pid;
  const n = name.trim().toLowerCase();
  return Object.values(s.players).find((p) => p.acct === acct && !p.connected && p.name.toLowerCase() === n)?.id ?? pid;
}

/** `now` is when they dropped or came back. If the giver drops mid-turn the clock stops until they return and tap Resume. */
export function setConnected(s: GameState, pid: string, connected: boolean, now = 0): GameState {
  if (!s.players[pid] || s.players[pid].connected === connected) return s;
  const next = clone(s);
  next.players[pid].connected = connected;
  if (connected) giveBack(next, pid);
  if (!connected) {
    next.players[pid].awaySince = now;
    const t = next.turn;
    if (now && next.phase === "turn" && t && t.giver === pid) {
      if (t.status === "live" && now < t.endsAt) { t.status = "paused"; t.pausedAt = now; t.pausedBy = "away"; }
      else if (t.status === "paused" && t.pausedBy === "giver") t.pausedBy = "away";
    }
  }
  return next;
}

/* ---------- who runs the game ---------- */

/** The host, or the TV that opened the room. */
export const runsGame = (s: GameState, pid: string) => pid === s.host || (!!s.screen && pid === s.screen);

/**
 * A room opened on a TV belongs to whoever set the night up: the first player signed in to an account. Until
 * one arrives the first phone in looks after it, because playing free never needs an account.
 */
function tvHost(next: GameState, pid: string): void {
  if (!next.screen || pid === next.host) return;
  const now = next.players[next.host];
  if (!now) next.host = pid;
  else if (next.phase === "lobby" && !next.hostSet && !now.acct && next.players[pid].acct) next.host = pid;
}

/** The host's app has put the game on a TV over AirPlay. That screen may move things along, like one opened at /tv; the host stays the host. */
export function useTv(s: GameState, tv: string): GameState {
  if (!/^tv[a-z0-9]{6,20}$/.test(tv) || s.players[tv]) throw new RuleError("bad_tv");
  if (s.screen === tv) return s;
  const next = clone(s);
  if (next.players[next.host]) next.hostSet = true;
  next.screen = tv;
  return next;
}

/** Hand hosting to someone else in the room. */
export function makeHost(s: GameState, pid: string): GameState {
  if (!s.players[pid]) throw new RuleError("no_such_player");
  const next = clone(s);
  next.host = pid;
  next.hostSet = true;
  delete next.hostWas; delete next.hostLeft;
  return next;
}

/* ---------- standing in for the host ---------- */

/** How long the host's phone must be gone before someone may stand in. */
export const HOST_AWAY_MS = 60 * 1000;

function giveBack(next: GameState, pid: string): void {
  if (next.hostWas === pid) { next.host = pid; delete next.hostWas; }
}

/** When the host dropped (1 if they left outright), or null while they're here or the host is a TV. */
export function hostGoneSince(s: GameState): number | null {
  if (s.hostLeft) return 1;
  const h = s.players[s.host];
  return h && !h.connected ? h.awaySince || 1 : null;
}

/**
 * A signed-in player takes over hosting. Nothing else changes: the bowl is already dealt, and the
 * original host keeps their seat, so any decks they brought stay with the room.
 */
export function takeHost(s: GameState, pid: string, ctx: Ctx): GameState {
  const p = s.players[pid];
  if (!p || pid === s.host) throw new RuleError("not_allowed");
  if (!p.acct) throw new RuleError("sign_in_to_host");
  const gone = hostGoneSince(s);
  if (gone === null || ctx.now - gone < HOST_AWAY_MS) throw new RuleError("host_is_here");
  const next = clone(s);
  // If a stand-in drops too, it still goes back to the original host, not to them.
  if (!s.hostLeft) next.hostWas = s.hostWas ?? s.host;
  next.host = pid;
  delete next.hostLeft;
  return next;
}

/** The host removes someone and keeps them out: by device, and by account if they're signed in. */
export function blockPlayer(s: GameState, pid: string): GameState {
  const p = s.players[pid];
  if (!p || pid === s.host) return s;
  const next = removePlayer(s, pid);
  next.blocked = [...(next.blocked ?? []), { pid, ...(p.acct ? { acct: p.acct } : {}) }];
  return next;
}

/* ---------- reporting ---------- */

const playerWritten = (c: BowlCard) => c.custom || isHouse(c.deck);
/**
 * Report a card a player wrote, from the end screen. It disappears for everyone, can't be saved from there, and
 * leaves the saved deck it came from for the rest of the night.
 */
export function reportCard(s: GameState, pid: string, index: number): GameState {
  requirePhase(s, "final");
  const c = s.bowl[index];
  if (!s.players[pid] || !c || !playerWritten(c)) throw new RuleError("not_allowed");
  if (c.pulled) return s;
  const next = clone(s);
  next.bowl[index].pulled = true;
  const from = (next.house ?? []).find((h) => houseKey(h.id) === c.deck);
  if (from) from.cards = from.cards.filter((x) => x !== c.text);
  return next;
}

export function removePlayer(s: GameState, pid: string): GameState {
  if (!s.players[pid]) return s;
  const next = clone(s);
  if (next.hostWas === pid) delete next.hostWas; // the stand-in keeps it
  if (next.host === pid) {
    if (next.hostWas) { next.host = next.hostWas; delete next.hostWas; }
    else if (next.screen) next.host = playerList(s).find((p) => p.id !== pid && p.connected)?.id ?? next.screen;
    else next.hostLeft = true;
  }
  // Keep the rotation pointing at the same person after someone goes. (If the current giver goes, endTurn below steps on.)
  const ending = next.phase === "turn" && next.turn?.giver === pid;
  const reaim = (members: string[], from: number) => {
    const line = members.filter((m) => s.players[m]?.locked && !s.players[m].lateJoiner);
    const gone = line.indexOf(pid);
    if (gone < 0) return from;
    const at = from % line.length;
    return (gone < at ? at - 1 : at) - (ending ? 1 : 0);
  };
  if (next.teams) next.teams.forEach((t) => { t.next = reaim(t.members, t.next); t.members = t.members.filter((m) => m !== pid); });
  next.orderIdx = reaim(next.order, next.orderIdx);
  next.order = next.order.filter((m) => m !== pid);
  delete next.players[pid];
  next.house = (next.house ?? []).filter((h) => h.by !== pid);
  if (next.phase === "lobby") pruneDecks(next); // a deck they brought leaves with them
  // Their cards stay in the bowl: the rulebook says so.
  if (next.turn && next.turn.giver === pid && next.phase === "turn") {
    return endTurn(next, "forced", { now: 0, random: Math.random });
  }
  return next;
}

/* ---------- dealing ---------- */

/**
 * Spreads themes out while cards are drawn: no two of a kind in one hand, and only one or two of a kind in
 * play across the room. It bends rather than fails: when nothing clean is left it takes the least-bad card.
 */
export class Spread {
  private count = new Map<string, number>();
  constructor(private cards: DeckCard[], readonly cap: Record<string, number>) {}
  add(i: number): void { for (const t of this.cards[i].themes ?? []) this.count.set(t, (this.count.get(t) ?? 0) + 1); }
  /** Take the best card for this hand out of the queue. Stays within the front card's tier and deck, so fresh cards still come first and decks stay evenly mixed. */
  draw(queue: number[], hand: number[], tier: (i: number) => number = () => 0): number {
    const held = new Set(hand.flatMap((i) => this.cards[i].themes ?? []));
    const front = queue[0], deck = this.cards[front].deck, level = tier(front);
    let best = 0, bestCost = Infinity;
    for (let k = 0; k < queue.length && bestCost > 0; k++) {
      const c = this.cards[queue[k]];
      if (c.deck !== deck || tier(queue[k]) !== level) continue;
      let cost = 0;
      for (const t of c.themes ?? []) cost += (held.has(t) ? 10 : 0) + Math.max(0, (this.count.get(t) ?? 0) + 1 - (this.cap[t] ?? 2));
      if (cost < bestCost) { best = k; bestCost = cost; }
    }
    const got = queue[best];
    queue[best] = front; // the passed-over card waits in its place
    queue.shift();
    this.add(got);
    return got;
  }
}

/** One or two of a theme per game, by how many there are to go round before the fresh cards run out. */
export function themeCaps(cards: DeckCard[], fresh: number[], dealt: number): Record<string, number> {
  const n: Record<string, number> = {};
  for (const i of fresh) for (const t of cards[i].themes ?? []) n[t] = (n[t] ?? 0) + 1;
  const share = dealt / Math.max(dealt, fresh.length);
  for (const t in n) n[t] = Math.min(2, Math.max(1, Math.round(n[t] * share)));
  return n;
}

/**
 * Build this game's dealable card list: filter to selected decks, drop all but
 * one card of each variant group, then deal HAND_SIZE to every player.
 * `groups` holds arrays of card ids that are the same joke in new clothes.
 */
export function deal(s: GameState, allCards: DeckCard[], groups: string[][], ctx: Ctx): GameState {
  requirePhase(s, "lobby");
  const players = playerList(s);
  const min = MIN_PLAYERS[s.settings.mode];
  if (players.length < min) throw new RuleError("too_few_players", `need ${min}`);

  const inDecks = allCards.filter((c) => s.settings.decks.includes(c.deck));
  const lastSeen = new Map((s.seenBefore ?? []).map((id, at) => [id, at] as const));
  const drop = new Set<string>();
  for (const g of groups) {
    const present = g.filter((id) => inDecks.some((c) => c.id === id));
    if (present.length > 1) {
      // Near-twins: if the room has seen one, that's the one that stays (at the back), not its unseen lookalike.
      const known = present.filter((id) => lastSeen.has(id));
      const from = known.length ? known : present;
      const keep = from[Math.floor(ctx.random() * from.length)];
      present.forEach((id) => id !== keep && drop.add(id));
    }
  }
  const cards = inDecks.filter((c) => !drop.has(c.id));
  if (cards.length < players.length * HAND_SIZE) throw new RuleError("deck_too_small");

  // Cards this room hasn't seen come first, then the ones it saw longest ago. Each part is dealt evenly
  // across decks by interleaving shuffled per-deck queues.
  const interleave = (idx: number[]): number[] => {
    const byDeck = new Map<string, number[]>();
    idx.forEach((i) => byDeck.set(cards[i].deck, [...(byDeck.get(cards[i].deck) ?? []), i]));
    const queues = [...byDeck.values()].map((q) => shuffle(q, ctx.random));
    const out: number[] = [];
    for (let k = 0; queues.some((q) => q.length); k++) { const q = queues[k % queues.length]; if (q.length) out.push(q.shift()!); }
    return out;
  };
  const all = cards.map((_, i) => i);
  const order = interleave(all.filter((i) => !lastSeen.has(cards[i].id)));
  // Oldest first, in batches of one game's worth, so the same hands don't come round again together.
  const seen = all.filter((i) => lastSeen.has(cards[i].id)).sort((a, b) => lastSeen.get(cards[a].id)! - lastSeen.get(cards[b].id)!);
  const batch = players.length * HAND_SIZE;
  for (let k = 0; k < seen.length; k += batch) order.push(...interleave(seen.slice(k, k + batch)));

  const next = clone(s);
  next.cards = cards;
  next.phase = "pick";
  const spread = new Spread(cards, themeCaps(cards, order.filter((i) => !lastSeen.has(cards[i].id)), batch));
  const tier = (i: number) => (lastSeen.has(cards[i].id) ? 1 : 0);
  const hands = new Map(players.map((p) => [p.id, [] as number[]]));
  for (const p of players) for (let k = 0; k < HAND_SIZE; k++) hands.get(p.id)!.push(spread.draw(order, hands.get(p.id)!, tier));
  next.themeCap = spread.cap;
  for (const p of players) {
    next.players[p.id].hand = hands.get(p.id)!;
    next.players[p.id].locked = false;
    next.players[p.id].picks = [];
    next.players[p.id].swaps = 0;
  }
  next.spare = order;
  next.gameNo = (s.gameNo ?? 0) + 1;
  next.shown = [];
  noteShown(next, players.flatMap((p) => next.players[p.id].hand));

  if (s.settings.mode === "teams") {
    const ids = shuffle(players.map((p) => p.id), ctx.random);
    const mk = (name: string, members: string[]): Team => ({ name, members, pts: 0, next: 0 });
    next.teams = [mk(TEAM_NAMES[0], ids.filter((_, i) => i % 2 === 0)), mk(TEAM_NAMES[1], ids.filter((_, i) => i % 2 === 1))];
  } else {
    next.teams = null;
    next.order = shuffle(players.map((p) => p.id), ctx.random);
    next.orderIdx = 0;
    players.forEach((p) => (next.pts[p.id] = 0));
  }
  return next;
}

export function renameTeam(s: GameState, team: 0 | 1, name: string): GameState {
  if (!s.teams) throw new RuleError("no_teams");
  const bad = blockedText(name);
  if (bad) throw new RuleError(bad);
  const next = clone(s);
  next.teams![team].name = name.trim().slice(0, 20) || TEAM_NAMES[team];
  return next;
}

/** Host reshuffles the teams while everyone is still picking cards. */
export function shuffleTeams(s: GameState, ctx: Ctx): GameState {
  requirePhase(s, "pick");
  if (!s.teams) throw new RuleError("no_teams");
  const next = clone(s);
  const ids = shuffle(playerList(s).map((p) => p.id), ctx.random);
  next.teams![0].members = ids.filter((_, i) => i % 2 === 0);
  next.teams![1].members = ids.filter((_, i) => i % 2 === 1);
  return next;
}

export function movePlayerToTeam(s: GameState, pid: string, team: 0 | 1): GameState {
  requirePhase(s, "pick");
  if (!s.teams) throw new RuleError("no_teams");
  const next = clone(s);
  next.teams!.forEach((t) => (t.members = t.members.filter((m) => m !== pid)));
  next.teams![team].members.push(pid);
  return next;
}

/**
 * Swap the cards a player doesn't want for new ones, once per card they
 * have to pick (three picks, three swaps).
 * `keep` holds hand positions to leave alone; kept cards stay in the same slots.
 * New cards come off the front of the spare pile and discards go to the back,
 * so nobody is handed back what they just threw away unless the pile runs dry.
 */
export const maxSwaps = (s: GameState) => s.settings.cardsPerPlayer;

export function redrawHand(s: GameState, pid: string, keep: number[] = []): GameState {
  requirePhase(s, "pick");
  const p = s.players[pid];
  if (!p) throw new RuleError("no_such_player");
  if (p.locked) throw new RuleError("already_locked");
  if ((p.swaps ?? 0) >= maxSwaps(s)) throw new RuleError("no_swaps_left");
  if (!Array.isArray(keep) || keep.some((i) => !Number.isInteger(i) || i < 0 || i >= p.hand.length)) throw new RuleError("bad_hand_index");
  const out = p.hand.map((_, i) => i).filter((i) => !keep.includes(i)).slice(0, s.spare.length);
  if (!out.length) throw new RuleError("nothing_to_swap");
  const next = clone(s);
  const me = next.players[pid];
  // Same spreading as the deal, judged against the hands as they stand without the cards going back.
  // Order of preference: never seen by this room, seen in an earlier game, already turned down this game.
  const shown = new Set(s.shown ?? []), before = new Set(s.seenBefore ?? []);
  const tier = (i: number) => (shown.has(s.cards[i].id) ? 2 : before.has(s.cards[i].id) ? 1 : 0);
  const hand = keep.map((i) => me.hand[i]);
  const spread = new Spread(s.cards, s.themeCap ?? {});
  hand.forEach((i) => spread.add(i));
  Object.values(s.players).forEach((q) => { if (q.id !== pid) q.hand.forEach((i) => spread.add(i)); });
  const fresh = out.map(() => { const i = spread.draw(next.spare, hand, tier); hand.push(i); return i; });
  out.forEach((slot, k) => { next.spare.push(me.hand[slot]); me.hand[slot] = fresh[k]; });
  me.swaps = (p.swaps ?? 0) + 1;
  noteShown(next, fresh);
  return next;
}

/**
 * Lock a player's picks. Each pick is either {hand: index into their hand}
 * or {custom: text}. Must be exactly settings.cardsPerPlayer picks.
 */
export type Pick = { hand: number } | { custom: string };

export function lockPicks(s: GameState, pid: string, picks: Pick[]): GameState {
  requirePhase(s, "pick");
  const p = s.players[pid];
  if (!p) throw new RuleError("no_such_player");
  if (p.locked) throw new RuleError("already_locked");
  if (picks.length !== s.settings.cardsPerPlayer) throw new RuleError("wrong_pick_count");
  const seenHand = new Set<number>();
  const out: PickedCard[] = [];
  for (const pk of picks) {
    if ("hand" in pk) {
      if (pk.hand < 0 || pk.hand >= p.hand.length || seenHand.has(pk.hand)) throw new RuleError("bad_hand_index");
      seenHand.add(pk.hand);
      out.push({ text: s.cards[p.hand[pk.hand]].text, custom: false });
    } else {
      const t = pk.custom.trim();
      if (!t) throw new RuleError("empty_custom");
      if (t.length > CUSTOM_MAX_CHARS) throw new RuleError("custom_too_long");
      const bad = blockedText(t);
      if (bad) throw new RuleError(bad);
      out.push({ text: t, custom: true });
    }
  }
  const next = clone(s);
  next.players[pid].locked = true;
  next.players[pid].picks = out;
  return next;
}

export const allLocked = (s: GameState): boolean => playerList(s).every((p) => p.locked);

/* ---------- starting ---------- */

/**
 * Build the bowl from everyone who has locked in and begin round 1.
 * Unlocked players (when the host starts anyway) sit this game out as guessers.
 */
export function startGame(s: GameState, ctx: Ctx): GameState {
  requirePhase(s, "pick");
  const ready = playerList(s).filter((p) => p.locked);
  if (ready.length < MIN_PLAYERS[s.settings.mode]) throw new RuleError("too_few_players");
  const bowl: BowlCard[] = [];
  for (const p of ready) {
    for (const c of p.picks) {
      const deckCard = c.custom ? null : s.cards.find((d) => d.text === c.text);
      bowl.push({ text: c.text, custom: c.custom, by: p.id, deck: deckCard ? deckCard.deck : null, skips: 0, buzzes: 0 });
    }
  }
  const next = clone(s);
  next.bowl = shuffle(bowl, ctx.random);
  next.round = 0;
  next.given = {};
  if (s.settings.mode === "teams") {
    next.turnTeam = ctx.random() < 0.5 ? 0 : 1;
    next.turnsGiven = [0, 0];
    next.teams!.forEach((t) => { t.pts = 0; t.next = 0; });
  } else {
    ready.forEach((p) => (next.pts[p.id] = 0));
    next.orderIdx = 0;
  }
  return beginRound(next, ctx);
}

function beginRound(s: GameState, ctx: Ctx): GameState {
  const next = clone(s);
  next.phase = "round";
  next.pool = shuffle(next.bowl.map((_, i) => i), ctx.random);
  next.turn = null;
  if (next.settings.mode === "teams" && next.round > 0) {
    next.turnTeam = next.turnsGiven[0] <= next.turnsGiven[1] ? 0 : 1;
  }
  return next;
}

export const currentRound = (s: GameState) => ROUNDS[s.round];

/* ---------- turns ---------- */

/** Someone whose phone dropped this recently still gets their turn; the room waits for them (the host can skip). */
export const AWAY_GRACE_MS = 3 * 60 * 1000;

/**
 * Who gives clues next, and how far the rotation has to move to reach them. Positions are fixed for the
 * game, so one phone dropping never shifts anybody else's turn. Late joiners only guess. If everyone left
 * is long gone, the next in line is still named rather than the game stalling.
 */
function nextGiver(s: GameState, members: string[], from: number, now: number): { pid: string; offset: number } | null {
  const line = members.filter((pid) => s.players[pid]?.locked && !s.players[pid].lateJoiner);
  if (!line.length) return null;
  const here = (pid: string) => { const p = s.players[pid]; return p.connected || (now > 0 && !!p.awaySince && now - p.awaySince < AWAY_GRACE_MS); };
  for (let k = 0; k < line.length; k++) { const pid = line[(from + k) % line.length]; if (here(pid)) return { pid, offset: k }; }
  return { pid: line[from % line.length], offset: 0 };
}
const giverSlot = (s: GameState, now: number) =>
  s.settings.mode === "teams" ? nextGiver(s, s.teams![s.turnTeam].members, s.teams![s.turnTeam].next, now) : nextGiver(s, s.order, s.orderIdx, now);
export const giverFor = (s: GameState, now = 0): string | null => giverSlot(s, now)?.pid ?? null;

export function announceTurn(s: GameState, now = 0): GameState {
  requirePhase(s, "round");
  const next = clone(s);
  let slot = giverSlot(next, now);
  if (!slot && next.settings.mode === "teams") {
    // Everyone on this team has left the room: the other team plays on.
    next.turnTeam = (1 - next.turnTeam) as 0 | 1;
    slot = giverSlot(next, now);
  }
  if (!slot) throw new RuleError("no_eligible_giver");
  const giver = slot.pid;
  if (next.settings.mode === "teams") next.teams![next.turnTeam].next += slot.offset; else next.orderIdx += slot.offset;
  next.phase = "turn";
  next.turn = {
    giver, team: next.settings.mode === "teams" ? next.turnTeam : null, status: "ready", skips: 0, buzzes: 0,
    got: [], seen: [], cur: null, endsAt: 0, pausedAt: 0, pausedBy: null, giverPauseUsed: false, why: "", bonus: 0, credited: {},
  };
  return next;
}

/** Host skips a giver who isn't there. Rotation advances past them. */
export function skipGiver(s: GameState): GameState {
  requirePhase(s, "turn");
  if (s.turn!.status !== "ready") throw new RuleError("turn_already_live");
  const next = clone(s);
  if (s.settings.mode === "teams") next.teams![s.turnTeam].next++;
  else next.orderIdx++;
  next.phase = "round";
  next.turn = null;
  return next;
}

export function startTurn(s: GameState, pid: string, ctx: Ctx): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.giver !== pid) throw new RuleError("not_the_giver");
  if (t.status !== "ready") throw new RuleError("turn_already_live");
  if (!s.pool.length) throw new RuleError("bowl_empty");
  const next = clone(s);
  // Every turn is exactly timerSec long. Leftover seconds are never banked.
  next.turn!.status = "live";
  next.turn!.endsAt = ctx.now + s.settings.timerSec * 1000;
  next.turn!.cur = next.pool[0];
  next.turn!.seen = [next.pool[0]];
  return next;
}

const nextUnseen = (pool: number[], seen: number[]) => pool.find((i) => !seen.includes(i));

function advance(next: GameState, ctx: Ctx): GameState {
  const t = next.turn!;
  const nx = nextUnseen(next.pool, t.seen);
  if (nx === undefined) return endTurn(next, "empty", ctx);
  t.cur = nx;
  t.seen.push(nx);
  return next;
}

/** The giver taps Got it. In FFA pass the guesser's id. */
export function gotIt(s: GameState, pid: string, ctx: Ctx, guesserId?: string): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.giver !== pid) throw new RuleError("not_the_giver");
  if (t.status !== "live") throw new RuleError("turn_not_live");
  if (ctx.now >= t.endsAt) return tick(s, ctx);
  const next = clone(s);
  const nt = next.turn!;
  const cur = nt.cur!;
  next.pool = next.pool.filter((i) => i !== cur);
  nt.got.push(cur);
  next.given[pid] = (next.given[pid] ?? 0) + 1;
  if (s.settings.mode === "teams") {
    next.teams![nt.team!].pts++;
  } else {
    if (!guesserId || guesserId === pid || !s.players[guesserId]) throw new RuleError("need_guesser");
    next.pts[guesserId] = (next.pts[guesserId] ?? 0) + 1;
    nt.credited[cur] = guesserId;
  }
  return advance(next, ctx);
}

/** The giver taps Skip. Card goes back to the end of the pool; max skipsPerTurn. */
export function skip(s: GameState, pid: string, ctx: Ctx): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.giver !== pid) throw new RuleError("not_the_giver");
  if (t.status !== "live") throw new RuleError("turn_not_live");
  if (t.skips >= s.settings.skipsPerTurn) throw new RuleError("no_skips_left");
  if (ctx.now >= t.endsAt) return tick(s, ctx);
  const next = clone(s);
  const nt = next.turn!;
  const cur = nt.cur!;
  nt.skips++;
  next.bowl[cur].skips++;
  next.pool = [...next.pool.filter((i) => i !== cur), cur];
  return advance(next, ctx);
}

/**
 * Anyone in the room protests: the giver said a word on the card.
 * Only the giver can skip, but anyone can buzz. Penalty per settings.
 * Three buzzes in one turn end the turn.
 */
export function buzz(s: GameState, byPid: string, ctx: Ctx): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.status !== "live") throw new RuleError("turn_not_live");
  if (byPid === t.giver) throw new RuleError("giver_cannot_buzz");
  if (!s.players[byPid]) throw new RuleError("no_such_player");
  const next = clone(s);
  const nt = next.turn!;
  const cur = nt.cur!;
  nt.buzzes++;
  next.bowl[cur].buzzes++;
  if (s.settings.buzzPenalty === "point") {
    if (s.settings.mode === "teams") next.teams![nt.team!].pts = Math.max(0, next.teams![nt.team!].pts - 1);
    else next.pts[nt.giver] = Math.max(0, (next.pts[nt.giver] ?? 0) - 1);
  }
  if (nt.buzzes >= 3) return endTurn(next, "buzzed", ctx);
  if (s.settings.buzzPenalty === "none") return next;
  // 'card' (default) and 'point': the card is forfeited back into the bowl and the giver moves on.
  next.pool = [...next.pool.filter((i) => i !== cur), cur];
  return advance(next, ctx);
}

/** Giver pauses once per turn for 15 s; host pauses any time (pass host id). */
export function pause(s: GameState, pid: string, ctx: Ctx): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.status !== "live") throw new RuleError("turn_not_live");
  const isHost = runsGame(s, pid);
  if (!isHost) {
    if (pid !== t.giver) throw new RuleError("not_the_giver");
    if (t.giverPauseUsed) throw new RuleError("pause_used");
  }
  const next = clone(s);
  next.turn!.status = "paused";
  next.turn!.pausedAt = ctx.now;
  next.turn!.pausedBy = isHost ? "host" : "giver";
  if (!isHost) next.turn!.giverPauseUsed = true;
  return next;
}

export function resume(s: GameState, pid: string, ctx: Ctx): GameState {
  requirePhase(s, "turn");
  const t = s.turn!;
  if (t.status !== "paused") throw new RuleError("not_paused");
  if (!runsGame(s, pid) && pid !== t.giver) throw new RuleError("not_allowed");
  const next = clone(s);
  const nt = next.turn!;
  let pausedFor = ctx.now - nt.pausedAt;
  if (nt.pausedBy === "giver") pausedFor = Math.min(pausedFor, GIVER_PAUSE_MS);
  nt.endsAt += pausedFor;
  nt.pausedAt = 0;
  nt.pausedBy = null;
  nt.status = "live";
  return next;
}

/** Called by the server clock. Ends the turn when time is up; also auto-resumes a giver pause past 15 s. */
export function tick(s: GameState, ctx: Ctx): GameState {
  if (s.phase !== "turn" || !s.turn) return s;
  const t = s.turn;
  if (t.status === "paused" && t.pausedBy === "giver" && ctx.now - t.pausedAt >= GIVER_PAUSE_MS) {
    const resumed = resume(s, t.giver, { ...ctx, now: t.pausedAt + GIVER_PAUSE_MS });
    return tick(resumed, ctx);
  }
  if (t.status === "live" && ctx.now >= t.endsAt) return endTurn(s, "time", ctx);
  return s;
}

export const secondsLeft = (s: GameState, now: number): number => {
  const t = s.turn;
  if (!t || t.status === "ready" || t.status === "done") return 0;
  const end = t.status === "paused" ? t.endsAt + (now - t.pausedAt) : t.endsAt;
  return Math.max(0, Math.ceil((end - now) / 1000));
};

export function endTurn(s: GameState, why: Turn["why"], ctx: Ctx): GameState {
  if (s.phase !== "turn" || !s.turn) return s;
  const next = clone(s);
  const t = next.turn!;
  t.status = "done";
  t.why = why;
  // Leftover seconds vanish: when the bowl empties mid-turn, the turn simply ends.
  t.endsAt = 0;
  t.cur = null;
  if (s.settings.mode === "ffa") {
    t.bonus = Math.floor(t.got.length / 2);
    next.pts[t.giver] = (next.pts[t.giver] ?? 0) + t.bonus;
    next.orderIdx++;
  } else {
    next.teams![t.team!].next++;
    next.turnsGiven[t.team!]++;
  }
  next.phase = "turnend";
  return next;
}

/** Host moves on after a turn summary: next giver, next round, or final. */
export function continueGame(s: GameState, ctx: Ctx): GameState {
  requirePhase(s, "turnend");
  const next = clone(s);
  if (next.pool.length > 0) {
    if (next.settings.mode === "teams") next.turnTeam = (1 - next.turnTeam) as 0 | 1;
    next.phase = "round";
    next.turn = null;
    return announceTurn(next, ctx.now);
  }
  next.round++;
  if (next.round < next.settings.rounds) return beginRound(next, ctx);
  next.phase = "final";
  next.turn = null;
  return next;
}

/* ---------- results ---------- */

export interface Awards {
  winner: string; // team name, player name(s), or "tie"
  tie: boolean;
  bestGiver: { id: string; count: number } | null;
  mostSkipped: { index: number; text: string; skips: number } | null;
  hardestCustom: { index: number; text: string; by: string; skips: number } | null;
  /** Every custom card with its author, revealed at the end. */
  customs: { text: string; by: string; skips: number }[];
}

export function awards(s: GameState): Awards {
  requirePhase(s, "final");
  let winner = "";
  let tie = false;
  if (s.settings.mode === "teams") {
    const [a, b] = s.teams!;
    tie = a.pts === b.pts && s.suddenDeathWinner === null;
    winner = tie ? "tie" : s.suddenDeathWinner !== null ? s.teams![s.suddenDeathWinner].name : a.pts > b.pts ? a.name : b.name;
  } else {
    const ranked = activePlayers(s).sort((x, y) => (s.pts[y.id] ?? 0) - (s.pts[x.id] ?? 0));
    const top = ranked.filter((p) => s.pts[p.id] === s.pts[ranked[0].id]);
    tie = top.length > 1;
    winner = top.map((p) => p.name).join(" & ");
  }
  const givers = Object.entries(s.given).sort((a, b) => b[1] - a[1]);
  const bestGiver = givers.length ? { id: givers[0][0], count: givers[0][1] } : null;
  const bySkips = s.bowl.map((c, index) => ({ ...c, index })).filter((c) => !c.pulled).sort((a, b) => b.skips - a.skips);
  const mostSkipped = bySkips.length ? { index: bySkips[0].index, text: bySkips[0].text, skips: bySkips[0].skips } : null;
  const customs = bySkips.filter((c) => c.custom);
  const hardestCustom = customs.length ? { index: customs[0].index, text: customs[0].text, by: customs[0].by, skips: customs[0].skips } : null;
  return { winner, tie, bestGiver, mostSkipped, hardestCustom, customs: customs.map((c) => ({ text: c.text, by: c.by, skips: c.skips })) };
}

/** Tie-break: the host records which team won the sudden-death card. */
export function declareSuddenDeath(s: GameState, team: 0 | 1): GameState {
  requirePhase(s, "final");
  if (!s.teams) throw new RuleError("no_teams");
  if (s.teams[0].pts !== s.teams[1].pts) throw new RuleError("not_a_tie");
  const next = clone(s);
  next.suddenDeathWinner = team;
  return next;
}

/** Same room, same players, fresh bowl: back to the lobby keeping names and settings. */
/** What the main deck looked like this game: how many of its cards came up, and how many of those this room had seen in earlier games. */
export interface Recap { game: number; dealt: number; repeats: number; seen: number } // seen: different main-deck cards so far in this room

function noteShown(next: GameState, idx: number[]): void {
  next.shown = [...new Set([...(next.shown ?? []), ...idx.map((i) => next.cards[i].id)])];
}

export function recap(s: GameState): Recap {
  const main = new Set(s.cards.filter((c) => c.deck === "starter").map((c) => c.id));
  const dealt = (s.shown ?? []).filter((id) => main.has(id));
  const before = new Set(s.seenBefore ?? []);
  return { game: s.gameNo ?? 1, dealt: dealt.length, repeats: dealt.filter((id) => before.has(id)).length, seen: [...main].filter((id) => before.has(id) || dealt.includes(id)).length };
}

export function playAgain(s: GameState): GameState {
  requirePhase(s, "final");
  const next = clone(s);
  next.phase = "lobby";
  for (const p of Object.values(next.players)) {
    p.hand = []; p.locked = false; p.picks = []; p.swaps = 0; p.lateJoiner = false;
  }
  const again = new Set(s.shown ?? []);
  next.seenBefore = [...(s.seenBefore ?? []).filter((id) => !again.has(id)), ...again]; // in the order last seen
  next.shown = [];
  next.cards = []; next.spare = []; next.bowl = []; next.pool = []; next.round = 0;
  next.teams = null; next.turn = null; next.pts = {}; next.given = {}; next.order = []; next.orderIdx = 0;
  next.turnsGiven = [0, 0]; next.suddenDeathWinner = null;
  pruneDecks(next); // someone who left mid-game may have taken a deck with them
  return next;
}

/* ---------- views ---------- */

/**
 * What one player is allowed to see. Hands are private; the clue text is only
 * ever in the giver's view. This is what the server sends over the wire.
 */
export interface PlayerView {
  /** Decks the room may play right now: the union of everyone's accounts. */
  access: Access;
  code: string;
  phase: GameState["phase"];
  me: string;
  isHost: boolean;
  settings: Settings;
  players: { id: string; name: string; avatar: number; connected: boolean; locked: boolean; team: 0 | 1 | null; lateJoiner: boolean }[];
  hostName: string;
  hostGoneSince: number | null; // ms epoch; a signed-in player may take over HOST_AWAY_MS later
  canHost: boolean; // this player is signed in
  house: { id: string; name: string; by: string; count: number }[];
  myHand: { text: string; deck: string }[];
  mySwapsLeft: number;
  myLocked: boolean;
  teams: { name: string; pts: number; members: string[] }[] | null;
  pts: Record<string, number>;
  round: number;
  roundInfo: (typeof ROUNDS)[number] | null;
  bowlSize: number;
  poolSize: number;
  turn: null | {
    giver: string;
    team: 0 | 1 | null;
    status: Turn["status"];
    skips: number;
    skipsLeft: number;
    buzzes: number;
    gotCount: number;
    got: { text: string; custom: boolean; by: string}[];
    endsAt: number;
    pausedAt: number;
    pausedBy: "giver" | "host" | "away" | null;
    why: Turn["why"];
    bonus: number;
    /** Only present for the giver while live. */
    card: { text: string; custom: boolean; by: string | null; deck: string | null } | null;
    canPause: boolean;
  };
  awards: Awards | null;
  recap: Recap | null;
  /** End screen only: the cards players wrote, so one can be reported. */
  reportable: { index: number; text: string }[];
}

export function viewFor(s: GameState, pid: string): PlayerView {
  const me = s.players[pid];
  const t = s.turn;
  const isGiver = !!t && t.giver === pid;
  const showCard = isGiver && t!.status !== "ready" && t!.status !== "done" && t!.cur !== null;
  const cur = showCard ? s.bowl[t!.cur!] : null;
  return {
    code: s.code,
    phase: s.phase,
    me: pid,
    isHost: runsGame(s, pid),
    hostName: s.players[s.host]?.name ?? "",
    hostGoneSince: hostGoneSince(s),
    canHost: !!me?.acct,
    settings: s.settings,
    access: roomAccess(s),
    house: (s.house ?? []).map((h) => ({ id: h.id, name: h.name, by: h.by, count: h.cards.length })),
    players: playerList(s).map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, connected: p.connected, locked: p.locked, team: teamOf(s, p.id), lateJoiner: p.lateJoiner })),
    myHand: me && s.phase === "pick" ? me.hand.map((i) => ({ text: s.cards[i].text, deck: s.cards[i].deck })) : [],
    mySwapsLeft: maxSwaps(s) - (me?.swaps ?? 0),
    myLocked: me?.locked ?? false,
    teams: s.teams ? s.teams.map((x) => ({ name: x.name, pts: x.pts, members: x.members })) : null,
    pts: s.pts,
    round: s.round,
    roundInfo: s.phase === "lobby" || s.phase === "pick" ? null : ROUNDS[s.round] ?? null,
    bowlSize: s.bowl.length,
    poolSize: s.pool.length,
    turn: t
      ? {
          giver: t.giver, team: t.team, status: t.status, skips: t.skips, skipsLeft: Math.max(0, s.settings.skipsPerTurn - t.skips),
          buzzes: t.buzzes, gotCount: t.got.length,
          got: t.status === "done" ? t.got.map((i) => ({ text: s.bowl[i].text, custom: s.bowl[i].custom, by: s.bowl[i].by })) : [],
          endsAt: t.endsAt, pausedAt: t.pausedAt, pausedBy: t.pausedBy, why: t.why, bonus: t.bonus,
          card: cur ? { text: cur.text, custom: cur.custom, by: cur.custom ? cur.by : null, deck: cur.deck } : null,
          canPause: isGiver ? !t.giverPauseUsed : runsGame(s, pid),
        }
      : null,
    awards: s.phase === "final" ? awards(s) : null,
    recap: s.phase === "final" ? recap(s) : null,
    reportable: s.phase === "final" ? s.bowl.flatMap((c, index) => (playerWritten(c) && !c.pulled ? [{ index, text: c.text }] : [])) : [],
  };
}
