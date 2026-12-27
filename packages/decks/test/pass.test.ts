import { describe, it, expect } from "vitest";
import { decksReleasedDuring } from "../src/index";
const decks = [{ id: "launchdeck" }, { id: "summer", released: "2027-06-01" }, { id: "spooky", released: "2027-10-01" }, { id: "holiday", released: "2028-12-01" }];
const year = { starts_at: "2027-06-01T15:00:00.000Z", ends_at: "2028-06-01T15:00:00.000Z" };
describe("what a Pass member keeps", () => {
  it("keeps decks released during the membership after it ends, but nothing later", () => expect(decksReleasedDuring([year], "2030-01-01T00:00:00.000Z", decks)).toEqual(["summer", "spooky"]));
  it("doesn't hand over a deck before its release day", () => expect(decksReleasedDuring([year], "2027-07-01T00:00:00.000Z", decks)).toEqual(["summer"]));
  it("gives a returning member only what came out while they were one", () => expect(decksReleasedDuring([{ starts_at: "2028-11-01T00:00:00.000Z", ends_at: "2029-11-01T00:00:00.000Z" }], "2030-01-01T00:00:00.000Z", decks)).toEqual(["holiday"]));
  it("gives non-members nothing", () => expect(decksReleasedDuring([], "2030-01-01T00:00:00.000Z", decks)).toEqual([]));
});
