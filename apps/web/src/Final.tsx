/** Game over: the winner, the awards, the custom-card authors revealed, play again. */
import type { PlayerView } from "../../server/src/protocol";
import type { Connection } from "./net";
import { Avatar, Panel } from "./ui";
import { Scoreboard } from "./Turn";
import { SavePrompt } from "./House";
import { ReportCard } from "./Moderation";
import { DECK_SUMMARIES } from "@vulgar-acts/decks";

/**
 * Shown when nobody in the room owns the main deck. Every number is this room's own: repeats are main-deck
 * cards dealt or swapped in this game that this room had already been shown in an earlier one.
 */
export function Offer({ view, tv, customs }: { view: PlayerView; tv: boolean; customs: number }) {
  const main = DECK_SUMMARIES.find((d) => d.id === "starter")!;
  const more = main.count - main.freeCount;
  const r = view.recap;
  const seen = r && r.repeats > 0 ? r : null;
  return (
    <div class="nudge">
      <b>{seen ? `${seen.repeats} of the ${seen.dealt} main deck cards this game were repeats.` : r && r.game > 1 ? `You've seen ${r.seen} of the ${main.freeCount} free cards.` : `That was the free deck: ${main.freeCount} of ${main.count} cards.`}</b>{" "}
      The full main deck adds {more} new ones{customs > 0 ? " and saves the cards you wrote" : ""}. $4.99, one time.{" "}
      {tv ? <span>Get it at <b>vulgaracts.com/#store</b>.</span> : <span><a href="#store">Get the main deck</a> or <a href="#store">see all the decks</a>.</span>}
    </div>
  );
}

export function FinalScreen({ view, conn, tv = false }: { view: PlayerView; conn: Connection; tv?: boolean }) {
  const a = view.awards!;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "someone";
  const av = (id: string) => view.players.find((p) => p.id === id)?.avatar ?? 0;
  const winnerLine = a.tie ? "It's a tie!" : view.teams ? `${a.winner} wins!` : a.winner.includes("&") ? `${a.winner} share the win!` : `${a.winner} wins!`;

  // Everyone on the winning team, or the winner(s) of a free-for-all.
  const won = view.teams?.find((t) => t.name === a.winner);
  const top = Math.max(0, ...Object.values(view.pts));
  const winners = view.teams ? view.players.filter((p) => won?.members.includes(p.id)) : view.players.filter((p) => p.locked && view.pts[p.id] === top);
  const main = (
    <>
      <div class="alert win">
        <p class="tag ink">Game over</p>
        <h1 class={tv ? "huge" : ""}>{winnerLine}</h1>
        {!a.tie && <div class="winners">{winners.map((p) => <span key={p.id}><Avatar n={p.avatar} size={winners.length > 5 ? 48 : 64} /><b>{p.name}</b></span>)}</div>}
        {a.tie && view.teams && <p class="rule">Sudden death: one card, no sound, each team's best giver. First to get it wins.</p>}
      </div>
      {a.tie && view.teams && view.isHost && (
        <div class="row">
          {view.teams.map((t, i) => <button key={i} class={i === 0 ? "primary" : "yellow"} onClick={() => conn.action("suddenDeath", { team: i })}>{t.name} got it</button>)}
        </div>
      )}
      <Scoreboard view={view} />
      {!tv && a.customs.length > 0 && <SavePrompt room={view.code} cards={a.customs.map((c) => c.text)} />}
      {!view.access.starterFull && (
        <Offer view={view} tv={tv} customs={a.customs.length} />
      )}
    </>
  );
  const awards = (
    <>
      <Panel title="Awards">
        <div class="list">
          {a.bestGiver && <div><span>Best clue giver</span><span><Avatar n={av(a.bestGiver.id)} size={20} /> {name(a.bestGiver.id)} · {a.bestGiver.count}</span></div>}
          {a.mostSkipped && a.mostSkipped.skips > 0 && <div><span>Most skipped card</span><span>{a.mostSkipped.text} · {a.mostSkipped.skips}</span></div>}
          {a.hardestCustom && <div><span>Hardest inside joke</span><span>{a.hardestCustom.text} · by {name(a.hardestCustom.by)}</span></div>}
        </div>
      </Panel>
      {a.customs.length > 0 && (
        <Panel title="Who wrote what">
          <div class="list">{a.customs.map((c, i) => <div key={i}><span>{c.text}</span><span><Avatar n={av(c.by)} size={20} /> {name(c.by)}</span></div>)}</div>
          {tv && <p class="small ink">Save tonight's custom cards from your phone.</p>}
        </Panel>
      )}
      {view.isHost
        ? <div class="row"><button class="yellow" onClick={() => conn.action("playAgain")}>Play again, same room</button></div>
        : <p class="small">The host can start another game.</p>}
      {!tv && <ReportCard view={view} conn={conn} />}
    </>
  );
  if (tv) return <div class="cols"><div class="col">{main}</div><div class="col">{awards}</div></div>;
  return <>{main}{awards}</>;
}
