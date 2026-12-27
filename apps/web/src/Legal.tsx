/** Terms and Privacy. Plain English, kept honest to what the app actually does.
 *  Update the "Last updated" line and the lists below whenever the product changes
 *  (accounts, purchases and app-store builds will each need additions). */
import { Wordmark, Panel } from "./ui";

const UPDATED = "December 27, 2026";
const COMPANY = "Studio IO";
const CONTACT = "theimpossibleobjects@gmail.com";
const GOVERNING_LAW = "the State of California, United States"; // change if Studio IO is based elsewhere

const Back = () => <p class="small"><a href="#" onClick={(e) => { e.preventDefault(); location.hash = ""; }}>← Front page</a> · <a href="#" onClick={(e) => { e.preventDefault(); location.hash = "terms"; }}>Terms</a> · <a href="#" onClick={(e) => { e.preventDefault(); location.hash = "privacy"; }}>Privacy</a></p>;

export function Terms() {
  return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Terms</span></div>
      <Panel title="Terms of use">
        <p class="sub">Last updated {UPDATED}</p>
        <div class="legal">
          <p>Vulgar Acts is a party game made by {COMPANY} ("we", "us"). By using vulgaracts.com or any Vulgar Acts app (together, "the Game") you agree to these terms. If you don't agree, don't play. We've kept this short and in plain English; the short version doesn't make it less binding.</p>

          <h4>1. You must be an adult</h4>
          <p>The Game is for people aged 17 and over. Some decks are marked 18+ and contain explicit sexual content; by opening one you confirm you are at least 18 and that such material is legal to view where you are. If you are under 17, you may not use the Game.</p>

          <h4>2. It's offensive on purpose</h4>
          <p>The cards contain profanity, crude sexual humour, bodily functions and jokes about people, brands and pop culture. Nothing in the Game is a statement of fact about any real person or company, and references to real-world names are parody. If that's not for you, this isn't your game, and that's fine.</p>

          <h4>3. Your custom cards</h4>
          <p>Players can write their own cards during a game. You own what you write. You give us a limited licence to show it to the other people in your room so the Game works; it's held while the room exists and is never published, sold or used to train anything. Anyone in the game can save its custom cards to their own account and play them again with other people, so don't write anything you wouldn't want your friends to keep. You're responsible for what you write, and there is no tolerance for abuse.</p>
          <p><b>Not allowed:</b> child sexual abuse or exploitation, or anything sexual about a minor, in any form; slurs or hatred against a group; threats, harassment or bullying; sexual content about a real person who hasn't agreed to it; anyone's private contact details; and anything illegal. Some of this is blocked as you type.</p>
          <p><b>Reporting.</b> Tap "Report a card" on the end screen and pick a card a player wrote. It disappears for everyone in that room and is sent to us. We aim to review reports within 24 hours. The host can remove a player from a room and block them from coming back. We can remove content, close rooms and block accounts without notice, and we report child sexual abuse material to the authorities.</p>

          <h4>4. Our stuff</h4>
          <p>The Game, its cards, art, box designs, names and the "Vulgar Acts" mark belong to {COMPANY}. You may play it, show it on a screen at your party and share links to it. You may not copy the card decks, sell or redistribute them, scrape them, or use the art or name on your own products. Playing is a licence to play, not a transfer of anything.</p>

          <h4>5. Rooms and hosting</h4>
          <p>Rooms are temporary and open to anyone with the four-letter code. You decide who you give the code to. We may close idle rooms, cap room sizes and take the service down for maintenance at any time.</p>

          <h4>6. Accounts</h4>
          <p>Playing needs no account. Buying does: an account is just an email address, signed in with a code we email you. Keep that inbox yours; anyone who can read it can sign in as you. You can delete your account at any time from the Account page, which removes your email, your purchases and anything else we hold about you (see Privacy). Deleting an account doesn't refund purchases, and the decks go with it.</p>

          <h4>7. Buying decks</h4>
          <p>Decks, the full Starter and the Launch Collection are <b>one-time purchases</b>: pay once, they're on your account for good. They're licences to play, not transfers of the cards. Prices are shown before you pay, in US dollars, and may change for future buyers; a change never affects what you already own.</p>
          <p><b>Expansions need the main deck.</b> A single expansion can only be bought by someone who owns the full main deck, or together with it. The Launch Collection includes it. The main deck also lets you save custom cards to your account.</p>
          <p><b>Bring a deck.</b> A deck you own can be put in the bowl of any room you're playing in from a signed-in phone, so everyone there plays it that night. That's a feature, not a loophole; what you can't do is share your sign-in so others can use your decks when you're not there.</p>

          <h4>8. The Pass</h4>
          <p>The Vulgar Acts Pass is a <b>yearly subscription</b>. It gives you every new deck we release while your Pass is active. It adds to the Launch Collection, so you need to own the collection or buy it at the same time. Your first year may cost less than later years; both prices are shown before you pay. The lower first-year price is for your first Pass only. It renews automatically each year at the renewal price shown when you bought it (we'll email you before any price change), and you can cancel anytime from the Account page or your app store's subscription settings. Cancelling stops the renewal; your Pass keeps working until the end of the period you've paid for.</p>
          <p>When a Pass ends, you keep the Launch Collection and every deck released while your Pass was active. Decks released while you weren't a member aren't included, even if you rejoin later, but you can buy them individually. Any custom cards you've saved are yours and stay yours.</p>

          <h4>9. Refunds</h4>
          <p>Decks are delivered instantly and are playable the moment you buy them, so purchases are <b>final</b>, except: if a deck or the Pass didn't unlock, or you were charged twice, email us within 30 days and we'll fix it or refund it. Where the law where you live gives you a cooling-off right that can't be waived, that right applies. Purchases made through the Apple App Store or Google Play are refunded by that store under its rules, not by us, and those stores' terms also apply to those purchases.</p>

          <h4>10. Payments</h4>
          <p>Card payments on the web are processed by Stripe; in the apps, by Apple or Google. We never see or store your card number. Taxes are added where the law requires. If a payment fails or is reversed, we may remove what it paid for.</p>

          <h4>11. No warranty, limited liability</h4>
          <p>The Game is provided "as is". We don't promise it will always be available, bug-free, or that your friends will find it funny. To the fullest extent the law allows, {COMPANY} is not liable for any indirect, incidental or consequential loss arising from the Game, and our total liability to you is limited to the amount you paid us in the last twelve months.</p>

          <h4>12. Changes</h4>
          <p>We may update these terms. The date at the top tells you when. Continuing to play after a change means you accept it. If a change is significant we'll say so on the front page.</p>

          <h4>13. Law</h4>
          <p>These terms are governed by the laws of {GOVERNING_LAW}, and any dispute will be handled in the courts there, unless the law where you live gives you rights that can't be waived.</p>

          <h4>14. Contact</h4>
          <p>Questions, takedown requests or complaints: <a href={"mailto:" + CONTACT}>{CONTACT}</a>.</p>
        </div>
      </Panel>
      <Back />
    </>
  );
}

export function Privacy() {
  return (
    <>
      <div class="row between"><Wordmark small /><span class="pill">Privacy</span></div>
      <Panel title="Privacy">
        <p class="sub">Last updated {UPDATED}</p>
        <div class="legal">
          <p>Short version: we don't want your data. Playing needs no account, there are no passwords and no ads, and the only personal thing an account holds is your email and any custom cards you choose to save. Here's exactly what the Game touches.</p>

          <h4>What stays on your phone</h4>
          <p>The nickname and avatar you pick, whether you've confirmed you're 18+, and your sound setting are stored in your browser's local storage so you don't have to set them again. They never leave your device unless you join a room (see next). Clearing your browser data removes them. After a game, your phone also keeps that game's custom cards so you can save them; they stay on your phone until you do.</p>

          <h4>What a room sees</h4>
          <p>When you join a room, your nickname, avatar and any custom cards you write are sent to our server and shown to the other players in that room, because that's the game. The server keeps them only while the room is alive; a room with nobody connected is wiped automatically after six hours. If you're signed in, the room also notes which account you are while it's alive, so you can get your seat back from another browser or the app; other players never see that. Custom cards and names are checked automatically for slurs and other things we don't allow. We don't read them or use them for anything else unless someone reports one, and we only keep them longer if a player saves or reports them (see next).</p>

          <h4>Saved custom cards</h4>
          <p>A signed-in player can save a game's custom cards, including ones other people wrote, to their account. We store the card text and the deck name they choose, not who wrote each card. Nobody else sees them unless that player puts the deck in play in a room. They stay until that player deletes the deck or their account. If someone saved something about you and you want it gone, email us.</p>

          <h4>Reported cards</h4>
          <p>When a player reports a card, we keep the card's text, the nickname of the player it came from and, if they were signed in, their account id. We don't record who reported it. Reports are emailed to us by Resend, our mail provider, and deleted after 90 days.</p>

          <h4>Analytics</h4>
          <p>To find out which cards are duds, our server records a few anonymous game events: a room was created, which decks were chosen, a game started, a turn ended (how many cards were guessed, skipped or buzzed), which <em>built-in</em> cards were skipped, how many players and custom cards there were (never what they said), whether it was the room's first game or a later one, and how many cards were repeats. When something is bought we also record which product and the price, with nothing about who bought it. These events contain no nicknames, no custom card text and no room codes, and we don't try to link them to a person. We use PostHog to store and chart them. There is no analytics script in your browser and no tracking cookies.</p>

          <h4>Hosting</h4>
          <p>The Game runs on Cloudflare. Like any web host, Cloudflare sees your IP address and standard request logs for security and to serve the site; those logs are kept briefly under Cloudflare's own privacy policy. We don't use them to identify players.</p>

          <h4>Accounts</h4>
          <p>If you buy something, you create an account, and an account is one thing: your <b>email address</b>. We use it to sign you in (a code is emailed by our mail provider, Resend) and to remember what you've bought. We don't send marketing to it unless you ask us to. You stay signed in on that phone or browser until you sign out or don't use it for a year. Sign-in codes and sessions are stored only as one-way hashes. The email you're signing in with and the room you were last in are kept on your phone for a few hours, so you can pick up where you left off.</p>

          <h4>Purchases</h4>
          <p>Payments are handled by <b>Stripe</b> on the web and by Apple or Google in the apps. We receive a confirmation that you bought something and an ID for the transaction; we never see or store your card number. We keep a record of what you've bought (which deck, when, how much) because that's how the game knows what to unlock, and because tax and accounting rules require it. Stripe keeps its own records under its privacy policy.</p>

          <h4>Deleting your account</h4>
          <p>Account page → <b>Delete my account</b>. It's immediate: your email, your sign-ins, your decks and any saved custom cards are deleted, and an active Pass is cancelled. Purchase records are kept for seven years without your email attached, as tax law requires. Rooms you played in were already gone.</p>

          <h4>Children</h4>
          <p>The Game is for adults. We don't knowingly collect anything from anyone under 17. If you believe a child has used it, tell us and we'll delete anything we hold.</p>

          <h4>Your rights</h4>
          <p>Because we hold almost nothing, there's little to request, but you can ask us what we have, ask us to delete it, or complain, at <a href={"mailto:" + CONTACT}>{CONTACT}</a>. If you're in the EU/UK or California, the rights under GDPR/CCPA apply and we'll honour them.</p>

          <h4>Changes</h4>
          <p>If this policy changes, the date at the top changes with it. If we ever start collecting something new, we'll say so plainly here before we do.</p>
        </div>
      </Panel>
      <Back />
    </>
  );
}
