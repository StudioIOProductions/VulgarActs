/**
 * Reported custom cards. The card leaves the game at once (engine: reportCard); this keeps a record for a person
 * to look at and, when REPORT_TO is set, emails it to them. Who reported is never stored.
 */
import type { Env } from "./index";

export const REASONS = { hate: "Hateful", minor: "Sexual content about a minor", person: "Targets or exposes a real person", other: "Something else" } as const;
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

export async function fileReport(env: Env, r: { text: string; reason: string; authorName: string | null; authorAccount: string | null }): Promise<void> {
  const now = Date.now();
  if (env.DB) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM reports WHERE created_at < ?").bind(now - KEEP_MS),
      env.DB.prepare("INSERT INTO reports (id, text, reason, author_name, author_account, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), r.text, r.reason, r.authorName, r.authorAccount, now),
    ]);
  }
  if (env.RESEND_KEY && env.REPORT_TO) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM ?? "Vulgar Acts <info@vulgaracts.com>", to: [env.REPORT_TO], subject: "Vulgar Acts: a custom card was reported",
        text: `Card: ${r.text}\nReason: ${REASONS[r.reason as keyof typeof REASONS] ?? r.reason}\nBrought by: ${r.authorName ?? "someone who has left"}\nAccount: ${r.authorAccount ?? "not signed in"}\n\nThe card was already pulled from that game. To block the account from the service, see "Reported cards" in DEPLOY.md.`,
      }),
    });
    if (!res.ok) console.error("[report] email failed", res.status);
  }
}
