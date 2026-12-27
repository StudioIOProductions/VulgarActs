import { describe, it, expect } from "vitest";
import { blockedText } from "@vulgar-acts/engine";
import { UPCOMING, DECKS, ALL_CARDS, ALL_GROUPS, deckById, STARTER_FREE, themesOf } from "../src/index";

describe("decks", () => {
  it("only lists a deck as coming soon until it has cards", () => UPCOMING.forEach((u) => expect(deckById(u.id)).toBeUndefined()));
  it("ships Starter, After Dark, Office Party and Pop Culture Trash with the expected sizes", () => {
    expect(deckById("starter")!.cards.length).toBe(286);
    expect(deckById("afterdark")!.cards.length).toBe(67);
    expect(deckById("afterdark")!.rating).toBe("18+");
    expect(deckById("office")!.cards.length).toBe(68);
    expect(deckById("pop")!.cards.length).toBe(74);
  });
  it("has a unique id and non-empty text on every card", () => {
    const ids = new Set(ALL_CARDS.map((c) => c.id));
    expect(ids.size).toBe(ALL_CARDS.length);
    ALL_CARDS.forEach((c) => expect(c.text.trim().length).toBeGreaterThan(0));
  });
  it("keeps every card to 40 characters or fewer", () => {
    const long = ALL_CARDS.filter((c) => c.text.length > 40);
    expect(long.map((c) => c.text)).toEqual([]);
  });
  it("only groups cards that exist, and never groups a card twice", () => {
    const ids = new Set(ALL_CARDS.map((c) => c.id));
    const seen = new Set<string>();
    for (const g of ALL_GROUPS) {
      expect(g.length).toBeGreaterThan(1);
      for (const id of g) { expect(ids.has(id)).toBe(true); expect(seen.has(id)).toBe(false); seen.add(id); }
    }
  });
  it("never repeats a card text within a deck", () => {
    for (const d of DECKS) expect(new Set(d.cards.map((c) => c.text.toLowerCase())).size).toBe(d.cards.length);
  });
  it("gives everyone 120 real Starter cards", () => {
    const ids = new Set(deckById("starter")!.cards.map((c) => c.id));
    expect(new Set(STARTER_FREE).size).toBe(120);
    STARTER_FREE.forEach((id) => expect(ids.has(id)).toBe(true));
  });
  it("tags what a card is about, and isn't fooled by lookalike words", () => {
    expect(themesOf("Tyrannosaurus-PECS")).toEqual(["dinosaurs"]);
    expect(themesOf("Shedding your teeth daily")).toEqual(["teeth"]);
    expect(themesOf("Touch my boobies")).toEqual(["boobs"]);
    expect(themesOf("Accidental vasectomy")).not.toContain("teeth");
    expect(themesOf("My pet corn dog")).toEqual([]);
    expect(themesOf("Signing your own birthday card")).toEqual([]);
  });
  it("has nothing the players' own filter would refuse", () => {
    expect(ALL_CARDS.filter((c) => blockedText(c.text)).map((c) => c.text)).toEqual([]);
  });
});
