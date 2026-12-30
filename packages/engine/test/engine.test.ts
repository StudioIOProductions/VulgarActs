import { describe, it, expect } from "vitest";
import * as E from "../src/index";
import type { GameState, DeckCard, Ctx } from "../src/index";

/* ---------- fixtures ---------- */

const CARDS: DeckCard[] = [];
for (let i = 0; i < 60; i++) CARDS.push({ id: `s${i}`, text: `Starter card ${i}`, deck: "starter" });
for (let i = 0; i < 30; i++) CARDS.push({ id: `d${i}`, text: `Dark card ${i}`, deck: "afterdark" });
const GROUPS = [["s0", "s1"], ["s2", "s3", "s4"], ["s5", "d0"]];

/** Deterministic "random": cycles through a fixed sequence so shuffles are repeatable. */
function seeded(seed = 1): () => number {
  let x = seed;
  return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
}
const ctx = (now = 1_000_000, seed = 1): Ctx => ({ now, random: seeded(seed) });

const NAMES = ["Jordan", "Sam", "Riley", "Morgan", "Alex", "Casey"];
function lobby(n = 6, settings: Partial<E.Settings> = {}): GameState {
  let s = E.createGame("KXRT", "p1", settings);
  for (let i = 0; i < n; i++) s = E.join(s, `p${i + 1}`, NAMES[i] ?? `Player ${i + 1}`, ctx(1000 + i));
  return s;
}
function picked(n = 6, settings: Partial<E.Settings> = {}): GameState {
  let s = E.deal(lobby(n, settings), CARDS, GROUPS, ctx());
  for (const p of E.playerList(s)) {
    const picks: E.Pick[] = [];
    for (let i = 0; i < s.settings.cardsPerPlayer; i++) picks.push({ hand: i });
    s = E.lockPicks(s, p.id, picks);
  }
  return s;
}
function started(n = 6, settings: Partial<E.Settings> = {}): GameState {
  return E.startGame(picked(n, settings), ctx());
}
function live(n = 6, settings: Partial<E.Settings> = {}): GameState {
  let s = E.announceTurn(started(n, settings));
  return E.startTurn(s, s.turn!.giver, ctx());
}

/* ---------- lobby ---------- */

describe("room codes", () => {
  it("are four consonants so they never spell a word", () => {
    expect(E.makeRoomCode()).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  });
});

describe("joining", () => {
  it("adds players with trimmed names capped at 14 characters", () => {
    const s = E.join(E.createGame("KXRT", "p1"), "p1", "  Jordan Burbank-Longname  ", ctx());
    expect(s.players.p1.name).toBe("Jordan Burbank");
  });
  it("gives everyone a different character, and lets you keep yours when you come back", () => {
    let s = E.createGame("KXRT", "p1");
    for (let i = 1; i <= 16; i++) s = E.join(s, "p" + i, "P" + i, ctx(i), 3);
    expect(new Set(Object.values(s.players).map((p) => p.avatar)).size).toBe(16);
    const had = s.players.p2.avatar;
    expect(E.join(s, "p2", "P2", ctx(), 3).players.p2.avatar).toBe(had);
    s = E.removePlayer(s, "p1");
    expect(E.join(s, "p2", "P2", ctx(), 3).players.p2.avatar).toBe(3); // freed up again
  });
  it("stores a chosen avatar and falls back to 0 for a bad one", () => {
    let s = E.join(E.createGame("KXRT", "p1"), "p1", "Jordan", ctx(), 7);
    expect(s.players.p1.avatar).toBe(7);
    s = E.join(s, "p2", "Sam", ctx(), 99);
    expect(s.players.p2.avatar).toBe(0);
  });
  it("rejects empty names", () => {
    expect(() => E.join(E.createGame("KXRT", "p1"), "p1", "   ", ctx())).toThrow("empty_name");
  });
  it("caps the room at 16 players", () => {
    const s = lobby(16);
    expect(() => E.join(s, "p17", "One more", ctx())).toThrow("room_full");
  });
  it("rejoining with the same id keeps the seat and marks connected", () => {
    let s = lobby(4);
    s = E.setConnected(s, "p2", false);
    s = E.join(s, "p2", "Sam", ctx());
    expect(Object.keys(s.players).length).toBe(4);
    expect(s.players.p2.connected).toBe(true);
  });
});

describe("settings", () => {
  it("can only change in the lobby", () => {
    expect(() => E.updateSettings(picked(), { timerSec: 90 })).toThrow("wrong_phase");
  });
  it("must keep at least one deck", () => {
    expect(() => E.updateSettings(lobby(), { decks: [] })).toThrow("no_decks");
  });
});

/* ---------- dealing ---------- */

describe("dealing", () => {
  it("needs 4 players in Teams and 3 in Free-for-All", () => {
    expect(() => E.deal(lobby(3), CARDS, GROUPS, ctx())).toThrow("too_few_players");
    expect(E.deal(lobby(3, { mode: "ffa" }), CARDS, GROUPS, ctx()).phase).toBe("pick");
  });
  it("gives every player six cards nobody else holds", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    const all = E.playerList(s).flatMap((p) => p.hand);
    expect(all.length).toBe(36);
    expect(new Set(all).size).toBe(36);
    E.playerList(s).forEach((p) => expect(p.hand.length).toBe(E.HAND_SIZE));
  });
  it("deals only from the selected decks", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    E.playerList(s).forEach((p) => p.hand.forEach((i) => expect(s.cards[i].deck).toBe("starter")));
  });
  it("keeps only one card from each variant group", () => {
    const s = E.deal(lobby(6, { decks: ["starter", "afterdark"] }), CARDS, GROUPS, ctx());
    const ids = new Set(s.cards.map((c) => c.id));
    for (const g of GROUPS) expect(g.filter((id) => ids.has(id)).length).toBe(1);
  });
  it("deals evenly across two decks", () => {
    const s = E.deal(lobby(6, { decks: ["starter", "afterdark"] }), CARDS, GROUPS, ctx());
    const hand = s.players.p1.hand.map((i) => s.cards[i].deck);
    expect(hand.filter((d) => d === "starter").length).toBe(3);
    expect(hand.filter((d) => d === "afterdark").length).toBe(3);
  });
  it("refuses when the deck can't cover six per player", () => {
    const small = CARDS.slice(0, 20);
    expect(() => E.deal(lobby(), small, [], ctx())).toThrow("deck_too_small");
  });
  it("splits players into two teams that differ by at most one", () => {
    const s = E.deal(lobby(5), CARDS, GROUPS, ctx());
    const [a, b] = s.teams!;
    expect(Math.abs(a.members.length - b.members.length)).toBeLessThanOrEqual(1);
    expect(a.members.length + b.members.length).toBe(5);
  });
  it("lets the host reshuffle and move players between teams while picking", () => {
    let s = E.deal(lobby(6), CARDS, GROUPS, ctx());
    s = E.shuffleTeams(s, ctx(0, 9));
    expect(s.teams![0].members.length + s.teams![1].members.length).toBe(6);
    const who = s.teams![0].members[0];
    s = E.movePlayerToTeam(s, who, 1);
    expect(s.teams![1].members).toContain(who);
    expect(s.teams![0].members).not.toContain(who);
    s = E.renameTeam(s, 1, "The Degenerates");
    expect(s.teams![1].name).toBe("The Degenerates");
  });
  it("sets a random giver order in Free-for-All", () => {
    const s = E.deal(lobby(4, { mode: "ffa" }), CARDS, GROUPS, ctx());
    expect([...s.order].sort()).toEqual(["p1", "p2", "p3", "p4"]);
    expect(s.teams).toBeNull();
  });
});

describe("the bowl", () => {
  it("swaps only the cards a player isn't keeping, once per card they pick", () => {
    let s = E.deal(lobby(), CARDS, GROUPS, ctx());
    const start = [...s.players.p1.hand];
    const total = s.spare.length;
    for (let n = 0; n < 3; n++) {
      const before = [...s.players.p1.hand];
      s = E.redrawHand(s, "p1", [1, 4]);
      const after = s.players.p1.hand;
      expect([after[1], after[4]]).toEqual([start[1], start[4]]);
      [0, 2, 3, 5].forEach((i) => expect(before).not.toContain(after[i]));
      expect(new Set(after).size).toBe(6);
      expect(s.spare.length).toBe(total);
    }
    expect(E.viewFor(s, "p1").mySwapsLeft).toBe(0);
    expect(E.viewFor(s, "p2").mySwapsLeft).toBe(3);
    expect(() => E.redrawHand(s, "p1", [])).toThrow("no_swaps_left");
  });
  it("matches the number of swaps to the number of cards each player picks", () => {
    for (const cardsPerPlayer of [2, 4, 5]) {
      let s = E.deal(E.updateSettings(lobby(), { cardsPerPlayer }), CARDS, GROUPS, ctx());
      expect(E.viewFor(s, "p1").mySwapsLeft).toBe(cardsPerPlayer);
      for (let n = 0; n < cardsPerPlayer; n++) s = E.redrawHand(s, "p1", [0]);
      expect(() => E.redrawHand(s, "p1", [0])).toThrow("no_swaps_left");
    }
  });
  it("doesn't use up a swap when there is nothing to swap", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    expect(() => E.redrawHand(s, "p1", [0, 1, 2, 3, 4, 5])).toThrow("nothing_to_swap");
    expect(() => E.redrawHand({ ...s, spare: [] }, "p1", [])).toThrow("nothing_to_swap");
    expect(() => E.redrawHand(s, "p1", [9])).toThrow("bad_hand_index");
  });
  it("requires exactly cardsPerPlayer picks", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    expect(() => E.lockPicks(s, "p1", [{ hand: 0 }, { hand: 1 }])).toThrow("wrong_pick_count");
  });
  it("accepts a custom card in any slot, capped at 40 characters", () => {
    let s = E.deal(lobby(), CARDS, GROUPS, ctx());
    s = E.lockPicks(s, "p1", [{ hand: 0 }, { custom: "Morgan's 'quick' Target run" }, { hand: 2 }]);
    expect(s.players.p1.picks[1]).toEqual({ text: "Morgan's 'quick' Target run", custom: true });
    const long = "x".repeat(E.CUSTOM_MAX_CHARS + 1);
    expect(() => E.lockPicks(E.deal(lobby(), CARDS, GROUPS, ctx()), "p2", [{ custom: long }, { hand: 0 }, { hand: 1 }])).toThrow("custom_too_long");
  });
  it("rejects picking the same hand card twice", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    expect(() => E.lockPicks(s, "p1", [{ hand: 0 }, { hand: 0 }, { hand: 1 }])).toThrow("bad_hand_index");
  });
  it("holds cardsPerPlayer cards per locked player and is shuffled", () => {
    const s = started();
    expect(s.bowl.length).toBe(18);
    expect(s.pool.length).toBe(18);
    expect(new Set(s.bowl.map((c) => c.by)).size).toBe(6);
  });
  it("can hold 4 or 5 cards per player for small groups", () => {
    const s = started(4, { cardsPerPlayer: 5 });
    expect(s.bowl.length).toBe(20);
  });
  it("starts without the players who never locked in; they guess only", () => {
    let s = E.deal(lobby(), CARDS, GROUPS, ctx());
    for (const p of E.playerList(s).slice(0, 5)) s = E.lockPicks(s, p.id, [{ hand: 0 }, { hand: 1 }, { hand: 2 }]);
    s = E.startGame(s, ctx());
    expect(s.bowl.length).toBe(15);
    expect(s.bowl.some((c) => c.by === "p6")).toBe(false);
  });
  it("hides every other player's hand in their view", () => {
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    const v = E.viewFor(s, "p1");
    expect(v.myHand.length).toBe(6);
    expect(JSON.stringify(v)).not.toContain(s.cards[s.players.p2.hand[0]].text);
  });
});

/* ---------- turns ---------- */

describe("turn order", () => {
  it("picks a random team to start, then alternates", () => {
    let s = started();
    const first = s.turnTeam;
    s = E.announceTurn(s);
    s = E.startTurn(s, s.turn!.giver, ctx());
    s = E.endTurn(s, "time", ctx());
    s = E.continueGame(s, ctx());
    expect(s.turnTeam).toBe(1 - first);
  });
  it("rotates givers within a team in a fixed order", () => {
    let s = started();
    const team = s.teams![s.turnTeam];
    const g1 = E.giverFor(s);
    s = E.announceTurn(s); s = E.startTurn(s, g1!, ctx()); s = E.endTurn(s, "time", ctx()); s = E.continueGame(s, ctx());
    s = E.startTurn(s, s.turn!.giver, ctx()); s = E.endTurn(s, "time", ctx()); s = E.continueGame(s, ctx());
    const g2 = s.turn!.giver;
    expect(team.members).toContain(g1);
    expect(team.members).toContain(g2);
    expect(g2).not.toBe(g1);
  });
  it("skips a disconnected player when choosing the giver", () => {
    let s = started();
    const g = E.giverFor(s)!;
    s = E.setConnected(s, g, false);
    expect(E.giverFor(s)).not.toBe(g);
  });
  it("lets the host skip a giver who isn't there and advances rotation", () => {
    let s = E.announceTurn(started());
    const g = s.turn!.giver;
    s = E.skipGiver(s);
    expect(s.phase).toBe("round");
    expect(E.giverFor(s)).not.toBe(g);
  });
  it("only the giver can start the clock", () => {
    const s = E.announceTurn(started());
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    expect(() => E.startTurn(s, other, ctx())).toThrow("not_the_giver");
  });
  it("sets the timer from settings when the clock starts", () => {
    const s = live(6, { timerSec: 45 });
    expect(s.turn!.endsAt).toBe(1_000_000 + 45_000);
    expect(E.secondsLeft(s, 1_000_000 + 10_000)).toBe(35);
  });
});

describe("got it", () => {
  it("removes the card from the pool, scores the team, and shows the next card", () => {
    let s = live();
    const cur = s.turn!.cur!;
    const team = s.turn!.team!;
    s = E.gotIt(s, s.turn!.giver, ctx());
    expect(s.pool).not.toContain(cur);
    expect(s.teams![team].pts).toBe(1);
    expect(s.turn!.cur).not.toBe(cur);
    expect(s.turn!.got).toEqual([cur]);
  });
  it("counts toward the giver's Best Giver tally", () => {
    let s = live();
    const g = s.turn!.giver;
    s = E.gotIt(s, g, ctx());
    expect(s.given[g]).toBe(1);
  });
  it("in Free-for-All credits the named guesser and refuses self-credit", () => {
    let s = live(4, { mode: "ffa" });
    const g = s.turn!.giver;
    const guesser = E.playerList(s).find((p) => p.id !== g)!.id;
    expect(() => E.gotIt(s, g, ctx())).toThrow("need_guesser");
    expect(() => E.gotIt(s, g, ctx(), g)).toThrow("need_guesser");
    s = E.gotIt(s, g, ctx(), guesser);
    expect(s.pts[guesser]).toBe(1);
  });
  it("after time is up, a late tap ends the turn instead of scoring", () => {
    let s = live();
    s = E.gotIt(s, s.turn!.giver, ctx(1_000_000 + 61_000));
    expect(s.phase).toBe("turnend");
    expect(s.turn!.why).toBe("time");
  });
});

describe("skipping", () => {
  it("allows three skips per turn and then disables", () => {
    let s = live();
    const g = s.turn!.giver;
    s = E.skip(s, g, ctx()); s = E.skip(s, g, ctx()); s = E.skip(s, g, ctx());
    expect(s.turn!.skips).toBe(3);
    expect(() => E.skip(s, g, ctx())).toThrow("no_skips_left");
    expect(E.viewFor(s, g).turn!.skipsLeft).toBe(0);
  });
  it("sends the skipped card to the back of the pool and never shows it again this turn", () => {
    let s = live();
    const g = s.turn!.giver;
    const first = s.turn!.cur!;
    s = E.skip(s, g, ctx());
    expect(s.pool[s.pool.length - 1]).toBe(first);
    for (let i = 0; i < 10 && s.phase === "turn"; i++) {
      expect(s.turn!.cur).not.toBe(first);
      s = E.gotIt(s, g, ctx());
    }
  });
  it("records the skip on the card for the Most Skipped award", () => {
    let s = live();
    const first = s.turn!.cur!;
    s = E.skip(s, s.turn!.giver, ctx());
    expect(s.bowl[first].skips).toBe(1);
  });
  it("skips per turn is a house rule", () => {
    let s = live(6, { skipsPerTurn: 0 });
    expect(() => E.skip(s, s.turn!.giver, ctx())).toThrow("no_skips_left");
  });
  it("only the giver can skip", () => {
    const s = live();
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    expect(() => E.skip(s, other, ctx())).toThrow("not_the_giver");
  });
});

describe("buzzing", () => {
  it("anyone but the giver can buzz", () => {
    const s = live();
    expect(() => E.buzz(s, s.turn!.giver, ctx())).toThrow("giver_cannot_buzz");
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    expect(E.buzz(s, other, ctx()).turn!.buzzes).toBe(1);
  });
  it("a teammate can buzz too", () => {
    const s = live();
    const mate = s.teams![s.turn!.team!].members.find((m) => m !== s.turn!.giver)!;
    expect(E.buzz(s, mate, ctx()).turn!.buzzes).toBe(1);
  });
  it("by default forfeits the card back into the bowl and moves on", () => {
    let s = live();
    const cur = s.turn!.cur!;
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    s = E.buzz(s, other, ctx());
    expect(s.pool).toContain(cur);
    expect(s.turn!.cur).not.toBe(cur);
    expect(s.teams![s.turn!.team!].pts).toBe(0);
  });
  it("with penalty 'point' the giving side loses a point, never below zero", () => {
    let s = live(6, { buzzPenalty: "point" });
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    s = E.buzz(s, other, ctx());
    expect(s.teams![s.turn!.team!].pts).toBe(0);
  });
  it("with penalty 'none' the card stays on screen", () => {
    let s = live(6, { buzzPenalty: "none" });
    const cur = s.turn!.cur!;
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    s = E.buzz(s, other, ctx());
    expect(s.turn!.cur).toBe(cur);
  });
  it("three buzzes end the turn", () => {
    let s = live();
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    s = E.buzz(s, other, ctx()); s = E.buzz(s, other, ctx()); s = E.buzz(s, other, ctx());
    expect(s.phase).toBe("turnend");
    expect(s.turn!.why).toBe("buzzed");
  });
});

describe("the clock", () => {
  it("ends the turn when time runs out and the card returns to the bowl", () => {
    let s = live();
    const cur = s.turn!.cur!;
    s = E.tick(s, ctx(1_000_000 + 60_000));
    expect(s.phase).toBe("turnend");
    expect(s.turn!.why).toBe("time");
    expect(s.pool).toContain(cur);
  });
  it("does nothing while time remains", () => {
    const s = live();
    expect(E.tick(s, ctx(1_000_000 + 30_000))).toBe(s);
  });
  it("lets the giver pause once for up to 15 seconds", () => {
    let s = live();
    const g = s.turn!.giver;
    s = E.pause(s, g, ctx(1_000_000 + 10_000));
    expect(s.turn!.status).toBe("paused");
    expect(E.secondsLeft(s, 1_000_000 + 20_000)).toBe(50);
    s = E.resume(s, g, ctx(1_000_000 + 40_000)); // 30 s later, capped to 15
    expect(s.turn!.endsAt).toBe(1_000_000 + 75_000);
    expect(() => E.pause(s, g, ctx())).toThrow("pause_used");
  });
  it("auto-resumes a giver pause after 15 seconds on the next tick", () => {
    let s = live();
    s = E.pause(s, s.turn!.giver, ctx(1_000_000 + 10_000));
    s = E.tick(s, ctx(1_000_000 + 30_000));
    expect(s.turn!.status).toBe("live");
    expect(s.turn!.endsAt).toBe(1_000_000 + 75_000);
  });
  it("lets the host pause at any time, with no limit", () => {
    let s = live();
    s = E.pause(s, "p1", ctx(1_000_000 + 10_000));
    s = E.tick(s, ctx(1_000_000 + 100_000));
    expect(s.turn!.status).toBe("paused");
    s = E.resume(s, "p1", ctx(1_000_000 + 100_000));
    expect(s.turn!.endsAt).toBe(1_000_000 + 150_000);
  });
  it("leftover seconds vanish when the bowl empties mid-turn; the next turn is a full 60 again", () => {
    let s = live(4, { cardsPerPlayer: 3 });
    const g = s.turn!.giver;
    while (s.phase === "turn") s = E.gotIt(s, g, ctx(1_000_000 + 5_000));
    expect(s.turn!.why).toBe("empty");
    s = E.continueGame(s, ctx());
    s = E.announceTurn(s);
    s = E.startTurn(s, s.turn!.giver, ctx(2_000_000));
    expect(s.turn!.endsAt).toBe(2_000_000 + 60_000);
  });
});

/* ---------- rounds ---------- */

function playRoundOut(s: GameState): GameState {
  // Every giver gets every card instantly until the pool empties.
  let guard = 0;
  while (s.phase !== "final" && guard++ < 200) {
    if (s.phase === "round") s = E.announceTurn(s);
    if (s.phase === "turn" && s.turn!.status === "ready") s = E.startTurn(s, s.turn!.giver, ctx());
    if (s.phase === "turn") {
      const g = s.turn!.giver;
      const guesser = s.settings.mode === "ffa" ? E.playerList(s).find((p) => p.id !== g)!.id : undefined;
      s = E.gotIt(s, g, ctx(), guesser);
    }
    if (s.phase === "turnend") {
      if (s.pool.length === 0) return s; // caller decides whether to continue
      s = E.continueGame(s, ctx());
    }
  }
  return s;
}

describe("rounds", () => {
  it("ends a round when the bowl is empty and the next round reuses every card", () => {
    let s = playRoundOut(started());
    expect(s.pool.length).toBe(0);
    s = E.continueGame(s, ctx());
    expect(s.phase).toBe("round");
    expect(s.round).toBe(1);
    expect(s.pool.length).toBe(18);
    expect(E.currentRound(s).name).toBe("One Word");
  });
  it("round two starts with whichever team gave fewer turns", () => {
    let s = playRoundOut(started());
    const fewer = s.turnsGiven[0] <= s.turnsGiven[1] ? 0 : 1;
    s = E.continueGame(s, ctx());
    expect(s.turnTeam).toBe(fewer);
  });
  it("a two-round game ends after One Word", () => {
    let s = playRoundOut(started(6, { rounds: 2 }));
    s = E.continueGame(s, ctx());
    s = playRoundOut(s);
    s = E.continueGame(s, ctx());
    expect(s.phase).toBe("final");
  });
  it("a three-round game ends after Act Only with scores carried across rounds", () => {
    let s = started();
    for (let r = 0; r < 3; r++) { s = playRoundOut(s); s = E.continueGame(s, ctx()); }
    expect(s.phase).toBe("final");
    expect(s.teams![0].pts + s.teams![1].pts).toBe(54);
  });
});

/* ---------- scoring and awards ---------- */

describe("Free-for-All scoring", () => {
  it("gives the giver one bonus point per two cards guessed, rounded down", () => {
    let s = live(4, { mode: "ffa" });
    const g = s.turn!.giver;
    const guesser = E.playerList(s).find((p) => p.id !== g)!.id;
    for (let i = 0; i < 5; i++) s = E.gotIt(s, g, ctx(), guesser);
    s = E.tick(s, ctx(1_000_000 + 60_000));
    expect(s.turn!.bonus).toBe(2);
    expect(s.pts[g]).toBe(2);
    expect(s.pts[guesser]).toBe(5);
  });
  it("never deducts for wrong shouts (there is no such action)", () => {
    expect((E as any).wrongGuess).toBeUndefined();
  });
});

describe("awards", () => {
  it("names the winning team, or a tie", () => {
    let s = started();
    for (let r = 0; r < 3; r++) { s = playRoundOut(s); s = E.continueGame(s, ctx()); }
    const a = E.awards(s);
    expect([s.teams![0].name, s.teams![1].name, "tie"]).toContain(a.winner);
    expect(a.tie).toBe(s.teams![0].pts === s.teams![1].pts);
  });
  it("tracks best giver, most skipped, and the hardest inside joke with its author", () => {
    let s = E.deal(lobby(4), CARDS, GROUPS, ctx());
    s = E.lockPicks(s, "p1", [{ custom: "Jordan's secret" }, { hand: 0 }, { hand: 1 }]);
    for (const id of ["p2", "p3", "p4"]) s = E.lockPicks(s, id, [{ hand: 0 }, { hand: 1 }, { hand: 2 }]);
    s = E.startGame(s, ctx());
    s = E.announceTurn(s); s = E.startTurn(s, s.turn!.giver, ctx());
    const g = s.turn!.giver;
    // skip until the custom card is on screen, then skip it too
    for (let i = 0; i < 3; i++) s = E.skip(s, g, ctx());
    s = E.tick(s, ctx(1_000_000 + 60_000));
    for (let r = 0; r < 3; r++) { s = E.continueGame(s, ctx()); s = playRoundOut(s); }
    s = E.continueGame(s, ctx());
    expect(s.phase).toBe("final");
    const a = E.awards(s);
    expect(a.bestGiver).not.toBeNull();
    expect(a.mostSkipped!.skips).toBeGreaterThanOrEqual(1);
    expect(a.hardestCustom!.text).toBe("Jordan's secret");
    expect(a.hardestCustom!.by).toBe("p1");
  });
  it("a tied team game is settled by a sudden-death call from the host", () => {
    let s = started();
    for (let r = 0; r < 3; r++) { s = playRoundOut(s); s = E.continueGame(s, ctx()); }
    s = { ...s, teams: [{ ...s.teams![0], pts: 9 }, { ...s.teams![1], pts: 9 }] };
    expect(E.awards(s).tie).toBe(true);
    s = E.declareSuddenDeath(s, 1);
    expect(E.awards(s).tie).toBe(false);
    expect(E.awards(s).winner).toBe(s.teams![1].name);
    expect(() => E.declareSuddenDeath({ ...s, teams: [{ ...s.teams![0], pts: 1 }, s.teams![1]] }, 0)).toThrow("not_a_tie");
  });
  it("Free-for-All ties share the win", () => {
    let s = started(4, { mode: "ffa" });
    for (let r = 0; r < 3; r++) { s = playRoundOut(s); s = E.continueGame(s, ctx()); }
    const a = E.awards(s);
    expect(a.winner.length).toBeGreaterThan(0);
    if (a.tie) expect(a.winner).toContain("&");
  });
});

/* ---------- messy rooms ---------- */

describe("real rooms", () => {
  it("a late joiner lands on the smaller team as a guesser and never gives clues this game", () => {
    let s = started(5);
    const smaller = s.teams![0].members.length <= s.teams![1].members.length ? 0 : 1;
    s = E.join(s, "p9", "Late Larry", ctx(9999));
    expect(s.teams![smaller].members).toContain("p9");
    expect(s.players.p9.lateJoiner).toBe(true);
    for (let i = 0; i < 20; i++) {
      expect(E.giverFor(s)).not.toBe("p9");
      s = E.announceTurn(s); s = E.startTurn(s, s.turn!.giver, ctx()); s = E.endTurn(s, "time", ctx());
      if (s.pool.length === 0) break;
      s = E.continueGame(s, ctx()); if (s.phase !== "round") { s = { ...s, phase: "round", turn: null }; }
    }
  });
  it("a removed player's cards stay in the bowl", () => {
    let s = started();
    const n = s.bowl.length;
    s = E.removePlayer(s, "p3");
    expect(s.bowl.length).toBe(n);
    expect(s.players.p3).toBeUndefined();
    expect(s.teams!.every((t) => !t.members.includes("p3"))).toBe(true);
  });
  it("removing the active giver ends the turn", () => {
    let s = live();
    s = E.removePlayer(s, s.turn!.giver);
    expect(s.phase).toBe("turnend");
    expect(s.turn!.why).toBe("forced");
  });
  it("a disconnected player's turn is skipped until they return", () => {
    let s = started();
    const g = E.giverFor(s)!;
    s = E.setConnected(s, g, false);
    s = E.announceTurn(s);
    expect(s.turn!.giver).not.toBe(g);
  });
  it("play again returns to the lobby with the same people and settings", () => {
    let s = started(6, { timerSec: 45 });
    for (let r = 0; r < 3; r++) { s = playRoundOut(s); s = E.continueGame(s, ctx()); }
    s = E.playAgain(s);
    expect(s.phase).toBe("lobby");
    expect(Object.keys(s.players).length).toBe(6);
    expect(s.settings.timerSec).toBe(45);
    expect(s.bowl.length).toBe(0);
  });
});

/* ---------- views: what goes over the wire ---------- */

describe("player views", () => {
  it("only the giver sees the clue text", () => {
    const s = live();
    const g = s.turn!.giver;
    const text = s.bowl[s.turn!.cur!].text;
    expect(E.viewFor(s, g).turn!.card!.text).toBe(text);
    for (const p of E.playerList(s)) {
      if (p.id === g) continue;
      const v = E.viewFor(s, p.id);
      expect(v.turn!.card).toBeNull();
      expect(JSON.stringify(v)).not.toContain(text);
    }
  });
  it("shows the custom card's author only to the giver, and only for custom cards", () => {
    let s = E.deal(lobby(4), CARDS, GROUPS, ctx());
    s = E.lockPicks(s, "p1", [{ custom: "Inside joke" }, { hand: 0 }, { hand: 1 }]);
    for (const id of ["p2", "p3", "p4"]) s = E.lockPicks(s, id, [{ hand: 0 }, { hand: 1 }, { hand: 2 }]);
    s = E.startGame(s, ctx());
    // force the custom card to the front
    const idx = s.bowl.findIndex((c) => c.custom);
    s = { ...s, pool: [idx, ...s.pool.filter((i) => i !== idx)] };
    s = E.announceTurn(s); s = E.startTurn(s, s.turn!.giver, ctx());
    const v = E.viewFor(s, s.turn!.giver);
    expect(v.turn!.card).toEqual({ text: "Inside joke", custom: true, by: "p1", deck: null });
  });
  it("everyone sees the timer, score, skips left and cards remaining", () => {
    const s = live();
    const other = E.playerList(s).find((p) => p.id !== s.turn!.giver)!.id;
    const v = E.viewFor(s, other);
    expect(v.turn!.endsAt).toBeGreaterThan(0);
    expect(v.poolSize).toBe(18);
    expect(v.turn!.skipsLeft).toBe(3);
    expect(v.teams!.length).toBe(2);
  });
  it("the turn summary lists what was got, including custom cards' authors", () => {
    let s = live();
    const g = s.turn!.giver;
    s = E.gotIt(s, g, ctx()); s = E.gotIt(s, g, ctx());
    s = E.tick(s, ctx(1_000_000 + 60_000));
    const v = E.viewFor(s, "p2");
    expect(v.turn!.got.length).toBe(2);
    expect(v.turn!.why).toBe("time");
  });
});

describe("entitlements", () => {
  const ctx = { now: 1000, random: () => 0.5 };
  it("a room can only play decks someone present owns", () => {
    let g = E.createGame("ABCD", "h");
    g = E.join(g, "h", "Host", ctx, 0);
    expect(E.roomAccess(g)).toEqual({ decks: ["starter"], starterFull: false });
    expect(() => E.updateSettings(g, { decks: ["starter", "afterdark"] })).toThrow(/deck_locked/);
    g = E.join(g, "p2", "Pat", ctx, 1, { decks: ["afterdark"], starterFull: true });
    expect(E.roomAccess(g)).toEqual({ decks: ["starter", "afterdark"], starterFull: true });
    g = E.updateSettings(g, { decks: ["starter", "afterdark"] });
    g = E.removePlayer(g, "p2");
    expect(g.settings.decks).toEqual(["starter"]);
    expect(E.roomAccess(g).starterFull).toBe(false);
  });
});

describe("phones that drop", () => {
  const T = 1_000_000;
  it("keeps the giver's turn if they only just dropped, but not if they're long gone", () => {
    let s = started();
    const g = E.giverFor(s)!;
    s = E.setConnected(s, g, false, T);
    expect(E.announceTurn(s, T + 60_000).turn!.giver).toBe(g);
    expect(E.announceTurn(s, T + E.AWAY_GRACE_MS + 1).turn!.giver).not.toBe(g);
  });
  it("one phone dropping never costs or repeats somebody else's turn", () => {
    let s = started(6);
    const line = s.teams![s.turnTeam].members;
    s = E.setConnected(s, line[0], false, 0); // long gone
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      s = E.announceTurn(s, T);
      if (line.includes(s.turn!.giver)) seen.push(s.turn!.giver);
      if (i === 1) s = E.setConnected(s, line[0], true, T); // and back
      s = E.startTurn(s, s.turn!.giver, ctx());
      s = { ...E.endTurn(s, "time", ctx()), phase: "round" as const, turn: null, turnTeam: (1 - s.turnTeam) as 0 | 1 };
    }
    expect(seen).toEqual([line[1], line[2], line[0]]);
  });
  it("stops the clock when the giver drops mid-turn and gives the time back", () => {
    let s = live();
    const g = s.turn!.giver, end = s.turn!.endsAt;
    s = E.setConnected(s, g, false, T + 10_000);
    expect(s.turn!.status).toBe("paused");
    s = E.tick(s, ctx(T + 600_000));
    expect(s.phase).toBe("turn");
    s = E.join(s, g, "Back", ctx(T + 100_000));
    expect(s.turn!.status).toBe("paused"); // they start it when they're ready
    s = E.resume(s, g, ctx(T + 100_000));
    expect(s.turn!.endsAt).toBe(end + 90_000);
    expect(s.turn!.giverPauseUsed).toBe(false);
  });
  it("never stalls: a whole team away still gets a giver, a whole team gone hands over", () => {
    let s = started();
    const t = s.turnTeam, team = [...s.teams![t].members];
    for (const p of team) s = E.setConnected(s, p, false, 0);
    expect(team).toContain(E.announceTurn(s, T).turn!.giver);
    for (const p of team) s = E.removePlayer(s, p);
    expect(E.announceTurn(s, T).turn!.team).toBe(1 - t);
  });
  it("removing someone keeps the rotation on the same person", () => {
    let s = started(6);
    s.teams![s.turnTeam].next = 1;
    const line = [...s.teams![s.turnTeam].members];
    expect(E.giverFor(E.removePlayer(s, line[0]))).toBe(line[1]);
    expect(E.giverFor(E.removePlayer(s, line[1]))).toBe(line[2]);
  });
  it("gives a signed-in player their seat back from another browser, and nobody else", () => {
    let s = E.join(E.createGame("KXRT", "p1"), "p1", "Jordan", ctx(), 0, undefined, "acct-1");
    expect(E.seatFor(s, "new", "Jordan", "acct-1")).toBe("new"); // still connected: a second person
    s = E.setConnected(s, "p1", false, T);
    expect(E.seatFor(s, "new", "jordan ", "acct-1")).toBe("p1");
    expect(E.seatFor(s, "new", "Becca", "acct-1")).toBe("new");
    expect(E.seatFor(s, "new", "Jordan", "acct-2")).toBe("new");
    expect(E.seatFor(s, "new", "Jordan")).toBe("new");
    expect(JSON.stringify(E.viewFor(s, "p1"))).not.toContain("acct-1");
  });
});

describe("standing in for the host", () => {
  const T = 1_000_000;
  const withAccts = () => { let s = lobby(); s = E.join(s, "p1", "Jordan", ctx(), 0, { decks: ["afterdark"], starterFull: true }, "a1"); return E.join(s, "p2", "Sam", ctx(), 0, undefined, "a2"); };
  it("only a signed-in player, only after a minute, and only when the host is away", () => {
    let s = withAccts();
    expect(() => E.takeHost(s, "p2", ctx(T))).toThrow("host_is_here");
    s = E.setConnected(s, "p1", false, T);
    expect(() => E.takeHost(s, "p2", ctx(T + 30_000))).toThrow("host_is_here");
    expect(() => E.takeHost(s, "p3", ctx(T + 61_000))).toThrow("sign_in_to_host");
    expect(E.takeHost(s, "p2", ctx(T + 61_000)).host).toBe("p2");
  });
  it("keeps the original host's decks in the room and gives hosting back when they return", () => {
    let s = E.updateSettings(withAccts(), { decks: ["starter", "afterdark"] });
    s = E.takeHost(E.setConnected(s, "p1", false, T), "p2", ctx(T + 61_000));
    expect(s.settings.decks).toContain("afterdark");
    expect(E.roomAccess(s).starterFull).toBe(true);
    s = E.join(s, "p1", "Jordan", ctx(T + 90_000));
    expect(s.host).toBe("p1");
    expect(s.hostWas).toBeUndefined();
  });
  it("lets someone take over at once when the host leaves for good, and never for a TV host", () => {
    let s = E.removePlayer(withAccts(), "p1");
    expect(E.takeHost(s, "p2", ctx(T)).host).toBe("p2");
    let tv = E.createGame("KXRT", "tv");
    tv = E.join(tv, "p2", "Sam", ctx(), 0, undefined, "a2");
    expect(E.hostGoneSince(tv)).toBeNull();
    expect(() => E.takeHost(tv, "p2", ctx(T))).toThrow("host_is_here");
  });
  it("passes on again if the stand-in drops, still owed to the original host", () => {
    let s = E.join(withAccts(), "p3", "Riley", ctx(), 0, undefined, "a3");
    s = E.takeHost(E.setConnected(s, "p1", false, T), "p2", ctx(T + 61_000));
    s = E.takeHost(E.setConnected(s, "p2", false, T + 70_000), "p3", ctx(T + 131_000));
    s = E.setConnected(s, "p2", true, T + 140_000);
    expect(s.host).toBe("p3");
    expect(E.setConnected(s, "p1", true, T + 150_000).host).toBe("p1");
  });
});

describe("repeat count", () => {
  const play = (s: GameState, seed: number) => {
    s = E.deal(s, CARDS, [], ctx(1, seed));
    const first = Object.values(s.players).flatMap((p) => p.hand.map((i) => s.cards[i].id));
    s = E.redrawHand(s, "p1", [0, 1, 2]);
    const swapped = s.players.p1.hand.slice(3).map((i) => s.cards[i].id);
    return { s: { ...s, phase: "final" as const }, ids: new Set([...first, ...swapped]) };
  };
  it("counts exactly the cards this room saw in an earlier game, swaps included", () => {
    const one = play(lobby(6), 3);
    expect(E.recap(one.s)).toEqual({ game: 1, dealt: one.ids.size, repeats: 0, seen: one.ids.size });
    const two = play(E.playAgain(one.s), 8);
    const both = [...two.ids].filter((id) => one.ids.has(id)).length;
    expect(both).toBeGreaterThan(0);
    expect(E.recap(two.s)).toEqual({ game: 2, dealt: two.ids.size, repeats: both, seen: one.ids.size + two.ids.size - both });
  });
  it("leaves saved custom cards out", () => {
    let s = E.bringHouse(lobby(), "p2", { id: "abc-1", name: "Lake", cards: ["one", "two", "three"] });
    s = E.deal(s, [...E.houseCards(s), ...CARDS], [], ctx());
    const main = Object.values(s.players).flatMap((p) => p.hand.map((i) => s.cards[i])).filter((c) => c.deck === "starter").length;
    expect(E.recap(s).dealt).toBe(main);
  });
  it("deals nothing twice until the room has seen everything, then the oldest first", () => {
    let s = lobby(4); // 24 a game from 60 cards: two clean games, then 12 fresh and 12 from game one
    const games: string[][] = [];
    for (let g = 0; g < 4; g++) {
      s = E.deal(s, CARDS, [], ctx(1, 11 + g));
      games.push(Object.values(s.players).flatMap((p) => p.hand.map((i) => s.cards[i].id)));
      s = E.playAgain({ ...s, phase: "final" });
    }
    const overlap = (a: number, b: number) => games[a].filter((id) => games[b].includes(id)).length;
    expect(overlap(1, 0)).toBe(0);
    expect(overlap(2, 1)).toBe(0);
    expect(overlap(2, 0)).toBe(12);
    expect(overlap(3, 0)).toBe(12); // the other half of game one
    expect(overlap(3, 2)).toBe(0);
  });
  it("offers unseen cards first when swapping", () => {
    let s = E.playAgain({ ...E.deal(lobby(4), CARDS, [], ctx(1, 5)), phase: "final" });
    const old = new Set(s.seenBefore);
    s = E.redrawHand(E.deal(s, CARDS, [], ctx(1, 6)), "p1");
    expect(s.players.p1.hand.some((i) => old.has(s.cards[i].id))).toBe(false);
  });
  it("treats a lookalike of a seen card as seen", () => {
    const s = { ...lobby(4), seenBefore: ["s0"] };
    expect(E.deal(s, CARDS, GROUPS, ctx()).cards.some((c) => c.id === "s1")).toBe(false);
  });
});

describe("spreading themes", () => {
  // 60 cards: six themes of five, thirty about nothing in particular.
  const themed = CARDS.slice(0, 60).map((c, i) => ({ ...c, deck: "starter", themes: i < 30 ? ["t" + (i % 6)] : [] }));
  const of = (s: GameState, pid: string) => s.players[pid].hand.flatMap((i) => s.cards[i].themes ?? []);
  it("never puts two of a theme in a hand or more than two in the room", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = E.deal(lobby(4), themed, [], ctx(1, seed));
      const all: string[] = [];
      for (const pid in s.players) { const t = of(s, pid); expect(new Set(t).size).toBe(t.length); all.push(...t); }
      for (const t of new Set(all)) expect(all.filter((x) => x === t).length).toBeLessThanOrEqual(2);
      expect(new Set(Object.values(s.players).flatMap((p) => p.hand)).size).toBe(24);
    }
  });
  it("keeps swaps to the same rule", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = E.redrawHand(E.deal(lobby(4), themed, [], ctx(1, seed)), "p1", [0, 1]);
      const t = of(s, "p1"); expect(new Set(t).size).toBe(t.length);
      expect(new Set([...Object.values(s.players).flatMap((p) => p.hand), ...s.spare]).size).toBe(60);
    }
  });
  it("still deals when every card is about the same thing", () => {
    const same = CARDS.slice(0, 40).map((c) => ({ ...c, themes: ["x"] }));
    const s = E.deal(lobby(6), same, [], ctx());
    expect(Object.values(s.players).every((p) => p.hand.length === E.HAND_SIZE)).toBe(true);
  });
});

describe("what players may write", () => {
  const rot = (w: string) => w.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97));
  it("lets the filth through", () => {
    for (const t of ["Dave's sinking boat", "Priya vs the GPS", "Fuck this parking meter", "Shitting on a snigger bar", "Spicy raccoon", "Baby with roid rage", "Naked in the Wendy's", "Marco's 30 year old couch sex", "Kids eating glue", "Grape stomping", "Therapist with a drum kit", "Child's Play VHS", "Mom's 2,000 bras"])
      expect([t, E.blockedText(t)]).toEqual([t, null]);
  });
  it("stops slurs, spelled around or not", () => {
    for (const w of ["snttbg", "fcvpf", "ergneqrq", "genaal"]) expect(E.blockedText("Some " + rot(w) + " thing")).toBe("blocked_slur");
    expect(E.blockedText(rot("s.n.t.t.b.g"))).toBe("blocked_slur");
    expect(E.blockedText(rot("snttbg").replace("o", "0"))).toBe("blocked_slur");
  });
  it("stops anything sexual about a minor, sexual violence, self-harm and contact details", () => {
    for (const t of ["Naked kids", "Sex with a 15 year old", "Schoolgirl stripper", "pedo party"]) expect(E.blockedText(t)).toBe("blocked_minor");
    for (const t of ["Raping the neighbour", "Kill yourself, Dave", "kys"]) expect(E.blockedText(t)).toBe("blocked_violence");
    for (const t of ["Call 555-123-4567", "dave@mail.com", "see www.dave"]) expect(E.blockedText(t)).toBe("blocked_contact");
  });
  it("is enforced on cards, names and team names", () => {
    const bad = rot("snttbg");
    expect(() => E.join(lobby(), "p9", bad, ctx())).toThrow("blocked_slur");
    const s = E.deal(lobby(), CARDS, GROUPS, ctx());
    expect(() => E.lockPicks(s, "p1", [{ custom: bad }, { hand: 0 }, { hand: 1 }])).toThrow("blocked_slur");
    expect(() => E.renameTeam(s, 0, bad)).toThrow("blocked_slur");
  });
});

describe("reporting and blocking", () => {
  it("lets the host's app put the room on a TV without the TV or a later sign-in taking over hosting", () => {
    let s = E.join(E.createGame("KXRT", "p1"), "p1", "Becca", ctx());
    s = E.useTv(s, "tvabc12345");
    expect(E.runsGame(s, "tvabc12345")).toBe(true);
    s = E.join(s, "p2", "Dev", ctx(), 1, undefined, "acct2");
    expect(s.host).toBe("p1");
    expect(Object.keys(s.players)).toEqual(["p1", "p2"]);
    expect(() => E.useTv(s, "p2")).toThrow();
  });
  it("lets anyone report a card a player wrote from the end screen, and nothing else", () => {
    let s = E.deal(lobby(4), CARDS, GROUPS, ctx());
    for (const p of E.playerList(s)) s = E.lockPicks(s, p.id, [{ custom: "card by " + p.name }, { hand: 0 }, { hand: 1 }]);
    s = E.startGame(s, ctx());
    const i = s.bowl.findIndex((b) => b.custom);
    expect(() => E.reportCard(s, "p2", i)).toThrow(); // not mid-game
    expect(E.viewFor(s, "p2").reportable).toEqual([]);
    const f = { ...s, phase: "final" as const };
    expect(E.viewFor(f, "p2").reportable.length).toBe(4);
    expect(() => E.reportCard(f, "p2", f.bowl.findIndex((b) => !b.custom))).toThrow("not_allowed");
    const r = E.reportCard(f, "p2", i);
    expect(JSON.stringify(E.viewFor(r, "p3"))).not.toContain(f.bowl[i].text);
  });
  it("keeps a blocked player out by device and by account; a removed one can come back", () => {
    let s = E.join(lobby(4), "p4", "Morgan", ctx(), 0, undefined, "a4");
    expect(E.join(E.removePlayer(s, "p4"), "p4", "Morgan", ctx()).players.p4).toBeTruthy();
    s = E.blockPlayer(s, "p4");
    expect(() => E.join(s, "p4", "Morgan", ctx())).toThrow("blocked_from_room");
    expect(() => E.join(s, "new", "Someone", ctx(), 0, undefined, "a4")).toThrow("blocked_from_room");
    expect(E.blockPlayer(s, "p1").players.p1).toBeTruthy(); // the host can't be blocked
  });
});

describe("rooms opened on a TV", () => {
  it("belongs to the first signed-in player, whoever scanned first", () => {
    let s = E.createGame("KXRT", "tv"); s.screen = "tv";
    s = E.join(s, "p1", "Becca", ctx());
    s = E.join(s, "p2", "Jordan", ctx(5), 1, undefined, "acct-j");
    expect(s.host).toBe("p2");
    expect(E.viewFor(s, "p1").isHost).toBe(false);
    s = E.join(s, "p3", "Marco", ctx(6), 2, undefined, "acct-m"); // a second account doesn't take it
    expect(s.host).toBe("p2");
    // signing in from the lobby counts too, but not once hosting was handed over or the game is on
    let t = E.join(E.createGame("KXRT", "tv"), "p1", "Becca", ctx()); t.screen = "tv"; t.host = "p1";
    t = E.join(t, "p2", "Jordan", ctx());
    expect(E.join(t, "p2", "Jordan", ctx(), 0, undefined, "acct-j").host).toBe("p2");
    expect(E.join(E.makeHost(t, "p1"), "p2", "Jordan", ctx(), 0, undefined, "acct-j").host).toBe("p1");
    expect(E.join({ ...t, phase: "round" }, "p2", "Jordan", ctx(), 0, undefined, "acct-j").host).toBe("p1");
  });
  it("has a host from the first phone on, keeps the TV able to run things, and moves on when the host leaves", () => {
    let s = E.createGame("KXRT", "tv"); s.screen = "tv";
    expect(E.runsGame(s, "tv")).toBe(true);
    s = E.join(s, "p1", "Jordan", ctx()); s = E.join(s, "p2", "Sam", ctx(5));
    expect(s.host).toBe("p1");
    expect(E.viewFor(s, "p1").isHost && E.viewFor(s, "tv").isHost).toBe(true);
    expect(E.viewFor(s, "p2").isHost).toBe(false);
    expect(E.makeHost(s, "p2").host).toBe("p2");
    s = E.removePlayer(s, "p1");
    expect(s.host).toBe("p2");
    s = E.removePlayer(s, "p2");
    expect(E.join(s, "p3", "Riley", ctx()).host).toBe("p3");
  });
});

describe("saved custom decks", () => {
  const deck = { id: "abc-1", name: " Lake House ", cards: ["Dave's boat", "dave's boat", "  ", "The raccoon incident", "x".repeat(60)] };
  it("tidies names and cards", () => {
    const c = E.cleanHouse(deck)!;
    expect(c.name).toBe("Lake House");
    expect(c.cards).toEqual(["Dave's boat", "The raccoon incident", "x".repeat(E.CUSTOM_MAX_CHARS)]);
    expect(E.cleanHouse({ name: "", cards: ["a"] })).toBeNull();
    expect(E.cleanHouse(null)).toBeNull();
  });
  it("puts a brought deck in play, deals it, and never shows its cards in the lobby", () => {
    let s = E.bringHouse(lobby(), "p2", deck);
    expect(s.settings.decks).toEqual(["starter", "house:abc-1"]);
    const v = E.viewFor(s, "p3");
    expect(v.house).toEqual([{ id: "abc-1", name: "Lake House", by: "p2", count: 3 }]);
    expect(JSON.stringify(v)).not.toContain("raccoon");
    s = E.deal(s, [...E.houseCards(s), ...CARDS], GROUPS, ctx());
    const dealt = E.playerList(s).flatMap((p) => p.hand.map((i) => s.cards[i].deck));
    expect(dealt.filter((d) => E.isHouse(d)).length).toBe(3);
  });
  it("leaves with its owner, and only the owner can take it back", () => {
    const s = E.bringHouse(lobby(), "p2", deck);
    expect(() => E.dropHouse(s, "p3", "abc-1")).toThrow("not_your_deck");
    expect(E.dropHouse(s, "p2", "abc-1").settings.decks).toEqual(["starter"]);
    expect(E.removePlayer(s, "p2").settings.decks).toEqual(["starter"]);
    expect(E.updateSettings(s, { decks: ["starter"] }).house!.length).toBe(1);
  });
});
