/**
 * Wire protocol between phones and the room server. Shared with the web app.
 * Clients send ClientMsg; the server answers with ServerMsg. Every state change
 * is pushed to every connected socket as that player's own `view`.
 */
import type { PlayerView, Settings, Pick } from "@vulgar-acts/engine";

export type ClientMsg =
  | { t: "join"; pid: string; name: string; avatar?: number }
  /** A host screen (TV, laptop): watches the room without taking a seat. Has host powers if it created the room. */
  | { t: "watch"; pid: string }
  | { t: "action"; name: ActionName; args?: Record<string, unknown> }
  | { t: "away" } // the phone is being put to sleep or the app sent to the background
  | { t: "beat" } // liveness; answered by the runtime without waking the room (BEAT)
  | { t: "ping" };

export type ActionName =
  | "makeHost"      // host: { pid }
  | "useTv"         // host: { tv } the host's app is showing the room on a TV
  | "report"        // { index }: end screen; a card a player wrote is hidden and logged
  | "block"         // host: { pid } remove and keep out
  | "takeHost"      // a signed-in player, once the host has been gone a minute
  | "settings"      // host: { patch: Partial<Settings> }
  | "deal"          // host
  | "redraw"
  | "lock"          // { picks: Pick[] }
  | "start"         // host (start game; { force?: boolean } to start without everyone locked)
  | "announce"      // host: pick the next giver
  | "skipGiver"     // host
  | "startTurn"     // giver
  | "gotIt"         // giver: { guesser?: string }
  | "skip"          // giver
  | "buzz"          // anyone but giver
  | "pause"         // giver or host
  | "resume"        // giver or host
  | "endTurn"       // host: force end
  | "continue"      // host
  | "playAgain"     // host
  | "remove"        // host: { pid }
  | "renameTeam"    // host: { team: 0|1, name }
  | "moveTeam"      // host: { pid, team: 0|1 }
  | "shuffleTeams"  // host
  | "suddenDeath"   // host: { team: 0|1 }
  | "bringHouse"    // { id, name, cards }: put a saved custom deck in play
  | "dropHouse"     // { id }: take your own back out
  | "leave";

export type ServerMsg =
  | { t: "view"; view: PlayerView; now: number }
  | { t: "error"; code: string; message?: string }
  | { t: "buzz"; by: string; at: number }
  | { t: "beat" }
  | { t: "pong"; now: number };

/** Exact bytes: the runtime matches this string itself. */
export const BEAT = '{"t":"beat"}';

export type { PlayerView, Settings, Pick };
