/**
 * House decks: custom cards saved after a game, reusable in any room.
 *
 *   GET    /api/house       -> { decks: [{ id, name, cards }] }
 *   POST   /api/house       { name, cards } -> { deck }   needs the full main deck (on its own, or via the Launch Collection or Pass)
 *   POST   /api/house/:id   { name, cards } -> { deck }   edit; owner only
 *   DELETE /api/house/:id   -> { ok }                     owner only
 *
 * Editing and playing what's already saved never needs a live purchase: saved cards stay the player's for good.
 */
import type { Env } from "./index";
import { cleanHouse, blockedText, BLOCKED_MESSAGE } from "@vulgar-acts/engine";
import { currentAccount, accountAccess } from "./auth";

const MAX_DECKS = 100;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
type Row = { id: string; name: string; cards: string };
const out = (r: Row) => ({ id: r.id, name: r.name, cards: JSON.parse(r.cards) as string[] });

/** The same rules as writing a card in a game; says which card is the problem. */
function refused(d: { name: string; cards: string[] }): string | null {
  for (const t of [d.name, ...d.cards]) { const b = blockedText(t); if (b) return `Can't save "${t}". ${BLOCKED_MESSAGE[b]}`; }
  return null;
}

export async function handleHouse(req: Request, env: Env, url: URL): Promise<Response | null> {
  if (!env.DB) return json({ error: "Saving isn't set up on this server." }, 503);
  const acct = await currentAccount(req, env);
  if (!acct) return json({ error: "sign_in" }, 401);
  const now = new Date().toISOString();

  if (url.pathname === "/api/house" && req.method === "GET") {
    const rows = await env.DB.prepare("SELECT id, name, cards FROM house_decks WHERE account_id = ? ORDER BY created_at DESC").bind(acct.id).all<Row>();
    return json({ decks: rows.results.map(out) });
  }

  if (url.pathname === "/api/house" && req.method === "POST") {
    if (!(await accountAccess(acct.id, env)).starterFull) return json({ error: "needs_main" }, 402);
    const d = cleanHouse(await req.json().catch(() => null));
    if (!d) return json({ error: "Give the deck a name and at least one card." }, 400);
    const why = refused(d);
    if (why) return json({ error: why }, 400);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM house_decks WHERE account_id = ?").bind(acct.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_DECKS) return json({ error: "That's a lot of decks. Delete one first." }, 409);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO house_decks (id, account_id, name, cards, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, acct.id, d.name, JSON.stringify(d.cards), now, now).run();
    return json({ deck: { id, ...d } });
  }

  const m = url.pathname.match(/^\/api\/house\/([0-9a-f-]{36})$/);
  if (m && req.method === "POST") {
    const d = cleanHouse(await req.json().catch(() => null));
    if (!d) return json({ error: "Give the deck a name and at least one card." }, 400);
    const why = refused(d);
    if (why) return json({ error: why }, 400);
    const r = await env.DB.prepare("UPDATE house_decks SET name = ?, cards = ?, updated_at = ? WHERE id = ? AND account_id = ?").bind(d.name, JSON.stringify(d.cards), now, m[1], acct.id).run();
    return r.meta.changes ? json({ deck: { id: m[1], ...d } }) : json({ error: "That deck is gone." }, 404);
  }
  if (m && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM house_decks WHERE id = ? AND account_id = ?").bind(m[1], acct.id).run();
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}
