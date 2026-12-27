/**
 * The decks that ship with the game, as data. Each deck is a JSON file with a
 * stable id per card (so skip-rate analytics can retire cards later) and
 * variant groups: cards that are the same joke in new clothes, of which only
 * one is dealt per game.
 */
import type { DeckCard } from "@vulgar-acts/engine";
import { themesOf } from "./themes";
export { themesOf };
import starter from "../decks/starter.json";
import afterdark from "../decks/afterdark.json";
import office from "../decks/office.json";
import pop from "../decks/pop.json";

export interface Deck {
  id: string;
  title: string;
  description: string;
  rating: "17+" | "18+";
  price: number;
  /** Card ids anyone may read before buying; absent or empty means the whole deck is free to read. */
  sample?: string[];
  /** For a deck with a paid "full" unlock: the card ids everyone gets for free. Absent means every card is free. */
  free?: string[];
  language: string;
  version: number;
  /** The day a deck came out, as an ISO date. Set it on every deck after the launch five: Pass members keep the decks released while they were members. */
  released?: string;
  /** Cover image path and the tile colours the deck picker uses. */
  art: string;
  color: string;
  ink: string;
  cards: { id: string; text: string }[];
  groups: string[][];
}

export const DECKS: Deck[] = [starter as Deck, afterdark as Deck, office as Deck, pop as Deck];
export const deckById = (id: string) => DECKS.find((d) => d.id === id);

/** Announced but not written yet. Each one drops off this list by itself the day its deck joins DECKS. */
export const UPCOMING = [
  { id: "patent", title: "Patent Rejected", blurb: "Inventions nobody asked for. Products that should not exist. Ideas the government turned down.", rating: "17+" as const, price: 2.99, art: "/img/box-patent.png", color: "#1E4FC2" },
  { id: "foulballs", title: "Foul Balls", blurb: "Sports, but nobody's proud of it. Bad calls, worse locker rooms and injuries you can't explain to a doctor.", rating: "17+" as const, price: 2.99, art: "/img/box-foulballs.png", color: "#16783E" },
].filter((u) => !DECKS.some((d) => d.id === u.id));

/** Every card from every deck, tagged with its deck, in the engine's shape. */
export const ALL_CARDS: DeckCard[] = DECKS.flatMap((d) => d.cards.map((c) => ({ id: c.id, text: c.text, deck: d.id, themes: themesOf(c.text) })));
export const ALL_GROUPS: string[][] = DECKS.flatMap((d) => d.groups);

/** Card ids in the Starter that everyone gets without paying. */
export const STARTER_FREE: string[] = (starter as Deck).free ?? [];

/** Decks released inside any of these membership periods. ISO strings compare in date order. */
export const decksReleasedDuring = (periods: { starts_at: string; ends_at: string }[], now = new Date().toISOString(), decks: Pick<Deck, "id" | "released">[] = DECKS): string[] =>
  decks.filter((d) => d.released && d.released <= now && periods.some((p) => p.starts_at.slice(0, 10) <= d.released! && d.released! <= p.ends_at)).map((d) => d.id);

/** What the lobby shows: id, title, size, rating. Never the cards. */
export const DECK_SUMMARIES = DECKS.map((d) => ({ id: d.id, title: d.title, description: d.description, rating: d.rating, count: d.cards.length, freeCount: d.free ? d.free.length : d.cards.length, price: d.price, art: d.art, color: d.color, ink: d.ink }));
