/** Shared types for the Vulgar Acts rules engine. */

export type Mode = "teams" | "ffa";
export type Phase = "lobby" | "pick" | "round" | "turn" | "turnend" | "final";
export type TurnStatus = "ready" | "live" | "paused" | "done";
export type TurnEnd = "time" | "empty" | "buzzed" | "forced" | "";
export type BuzzPenalty = "none" | "card" | "point";

export interface Settings {
  mode: Mode;
  rounds: 2 | 3;
  timerSec: number;
  cardsPerPlayer: number;
  decks: string[];
  skipsPerTurn: number;
  buzzPenalty: BuzzPenalty;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: "teams",
  rounds: 3,
  timerSec: 60,
  cardsPerPlayer: 3,
  decks: ["starter"],
  skipsPerTurn: 3,
  buzzPenalty: "card",
};

export interface Player {
  id: string;
  name: string;
  avatar: number; // 0..11, index into the avatar set
  joined: number;
  connected: boolean;
  awaySince?: number; // ms epoch of the last drop; only meaningful while not connected
  acct?: string; // signed-in account, so the same person can take their seat back from another browser or the app
  /** Indexes into the deck card list dealt to this player. */
  hand: number[];
  swaps: number; // times they have swapped cards this game
  locked: boolean;
  /** Final picks for the bowl; set when locked. */
  picks: PickedCard[];
  /** True if the player joined after the bowl was built. Guesser only this game. */
  lateJoiner: boolean;
  /** What this player's account brings to the room. Absent/empty for guests. */
  brings?: Access;
}

/** Decks a player (or a whole room) may use. The Starter is always playable; `starterFull` unlocks its paid cards. */
export interface Access {
  decks: string[];
  starterFull: boolean;
}

/** Custom cards someone saved from an earlier game and brought to this room. In play as deck id `house:<id>`. */
export interface HouseDeck {
  id: string;
  name: string;
  by: string; // player id
  cards: string[];
}

export interface DeckCard {
  id: string;
  text: string;
  deck: string;
  /** What it's about ("teeth", "farts"), used only to spread a deal out. */
  themes?: string[];
}

export interface PickedCard {
  text: string;
  custom: boolean;
}

export interface BowlCard {
  text: string;
  custom: boolean;
  by: string; // player id
  deck: string | null;
  skips: number;
  buzzes: number;
  pulled?: boolean; // reported from the end screen
}

export interface Team {
  name: string;
  members: string[];
  pts: number;
  /** Rotation pointer: next giver = members[next % members.length] among connected members. */
  next: number;
}

export interface Turn {
  giver: string;
  team: 0 | 1 | null;
  status: TurnStatus;
  skips: number;
  buzzes: number;
  got: number[]; // bowl indexes guessed this turn
  seen: number[]; // bowl indexes shown this turn (so skips don't recycle)
  cur: number | null; // bowl index on screen
  endsAt: number; // ms epoch; 0 when not live
  pausedAt: number; // ms epoch when paused; 0 otherwise
  pausedBy: "giver" | "host" | "away" | null; // "away": the giver's phone dropped, the clock waits for them
  giverPauseUsed: boolean;
  why: TurnEnd;
  bonus: number;
  credited: Record<number, string>; // bowl index -> guesser id (ffa)
}

export interface GameState {
  code: string;
  phase: Phase;
  host: string;
  /** Set while a signed-in player is standing in: the original host, who gets it back the moment they return. */
  hostWas?: string;
  /** The host left the room for good (as opposed to a TV host, who never has a seat). */
  hostLeft?: boolean;
  /** The TV or laptop that opened the room. It can run things too; the host is the first signed-in player (see tvHost). */
  screen?: string;
  /** Someone was handed hosting on purpose, so it no longer moves by itself. */
  hostSet?: boolean;
  settings: Settings;
  /** Absent in rooms created before saved decks existed. */
  house?: HouseDeck[];
  /** Card ids put in front of players this game, and in this room's earlier games (longest ago first). Fresh cards are dealt first; also the honest repeat count. */
  shown?: string[];
  seenBefore?: string[];
  /** How many cards of each theme this game should have in hands at once. */
  themeCap?: Record<string, number>;
  /** People the host blocked from this room. */
  blocked?: { pid: string; acct?: string }[];
  /** Which game this is for the room, from 1. */
  gameNo?: number;
  players: Record<string, Player>;
  cards: DeckCard[]; // dealable cards for this game, after variant filtering
  spare: number[]; // undealt card indexes, for redraws
  bowl: BowlCard[];
  pool: number[]; // bowl indexes still to be guessed this round, in draw order
  round: number; // 0-based
  teams: [Team, Team] | null;
  turnTeam: 0 | 1;
  turnsGiven: [number, number];
  order: string[]; // ffa giver order
  orderIdx: number;
  pts: Record<string, number>; // ffa points
  given: Record<string, number>; // cards got through per giver, all modes
  turn: Turn | null;
  /** Set by the host after a sudden-death tie-break. */
  suddenDeathWinner: 0 | 1 | null;
}

export interface Ctx {
  now: number;
  random: () => number;
}

export class RuleError extends Error {
  constructor(public code: string, message?: string) {
    super(message ? `${code}: ${message}` : code);
  }
}
