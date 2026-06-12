# Civitas — Product & Go-to-Market Plan

**From concept to first paying community deployment**
Prepared 2026-06-12. Execution owner: Sonnet 4.6. Strategy owner: this document.

---

## Where we actually are (read this first, executor)

The repo contains four working contracts deployed to XDC Apothem testnet (`deployments/apothem.json`), but they were written for a *civic/municipal* domain, not HOAs:

- `CitizenIdentity` — identity hashes with jurisdiction strings
- `PromiseRegistry` — **politician** promises with party affiliation
- `SpendingRecord` — **department** expenditures, currency hardcoded to `"CAD"`
- `CivicVote` — elections with candidates and parties

Three things follow that shape all execution work:

1. **The contracts need a domain rewrite, not a port.** "Politician" → board member, "department" → budget line, "election" → ballot measure / board election. This is a rename-plus-remodel, and it's the right moment to fix the deeper issues below.
2. **There is no access control.** Anyone can call `verifyCitizen`, `recordExpenditure`, `createElection`. In an HOA context, only the board records spending and only verified unit owners vote. Every contract needs role gating (board / property manager / resident) before anything touches mainnet.
3. **`CivicVote` leaks running tallies.** Candidate `voteCount` is publicly readable while the election is open. HOA elections need results sealed until close (commit-reveal, or tally held off-chain with on-chain ballot hashes). This is a hard requirement — visible running tallies change voting behavior and will fail any serious governance review.

There is no frontend, no backend, no wallet abstraction layer. The smart contracts are roughly 15% of the MVP; plan effort accordingly.

---

## 1. Minimum Viable Deployment

**Principle:** the first community goes live with the smallest feature set that lets them run one real governance cycle — an annual meeting with a binding vote — and lets every resident verify the result.

### Must be live

| Feature | Why it's in |
|---|---|
| **Tamper-proof resident voting** | The wedge. One vote per unit, sealed until close, verifiable receipt per voter, certified final tally. Supports board elections, budget ratification, and rule changes (a rule change *is* a vote type — don't build it as a separate feature). |
| **Board commitment registry** | The retention hook. "Board commits to repaving the lot by Oct 1" recorded permanently, status tracked (kept / in progress / broken), residents see the scoreboard. This is `PromiseRegistry` reframed. |
| **Budget & spending ledger** | The trust engine. Every expenditure: amount, vendor, category, document hash, timestamp. Residents browse it; nobody can quietly edit history. |
| **Unit-based identity & roster** | Foundation for everything. The board uploads the unit roster; each unit gets one voting credential. Identity hash on chain, PII off chain (see §8). |
| **Resident web app + board admin console** | No app, no product. Email magic-link auth, custodial keys, zero crypto vocabulary (see §4). |
| **Public verification page** | The proof point. A per-community page where anyone — including non-residents like prospective buyers — can verify vote tallies and spending records against the chain. |

### Explicitly cut from MVP

- Dues collection, maintenance requests, document storage (beyond hashes), announcements — all roadmap (§7).
- Native mobile apps — responsive web only.
- Self-service community signup — onboarding is white-glove for the first three communities (§3).
- Delegated/proxy voting — real HOAs use proxies, but ship direct voting first and add proxies in the first post-launch release; the first pilot's bylaws should be screened to allow direct e-voting.

**MVP success criteria:** one community completes one binding vote (≥ the participation rate of their last paper vote), the board records 3+ months of spending, and zero residents needed to learn what a wallet is.

---

## 2. Blockchain Selection

**Recommendation: deploy production to Base (Coinbase's Ethereum L2). Keep XDC Apothem as the staging/test network.**

### Why move off XDC for mainnet

The Apothem deployment was the right call for free iteration, and nothing is lost by keeping it for staging. But for production, Base wins on the dimensions that matter for *this* product:

- **Credibility is the product.** Civitas sells trust. "Records anchored to Ethereum via Base" survives due diligence by a skeptical board member's lawyer nephew; explaining XDC does not. The chain name will appear in sales conversations.
- **Tooling and longevity.** First-class support in viem/wagmi, Basescan verification, account-abstraction infra (ERC-4337 bundlers/paymasters from Alchemy, Pimlico, Coinbase itself), and an institution backing it that will outlive our sales cycle.
- **Cost is a non-issue either way.** An HOA writes a few hundred transactions a month. At Base fees (fractions of a cent post-EIP-4844), a 200-unit community costs under $5/month in gas. Chain cost is not a selection criterion; ecosystem is.
- **Migration cost is ~zero today.** The contracts are plain Solidity 0.8.28 with Hardhat; they're chain-agnostic EVM. The cost of switching only grows from here.

### Alternatives considered and rejected

- **Stay on XDC mainnet:** cheapest path from where we are, but weak explorer/AA tooling and a chain name that costs credibility in every sales conversation. Rejected for production; retained for staging.
- **Polygon PoS:** comparable cost and mature tooling, but a more crowded brand story and a weaker institutional trajectory than a Coinbase-operated L2. Close second; no feature we need is missing, so this is the fallback if Base terms ever change.
- **Ethereum L1:** maximum credibility, but per-transaction cost and confirmation latency are unjustifiable for hundreds of small records a month. The L2 inherits the credibility at 1/1000th the cost.
- **Private/permissioned chain (or plain signed database):** erases the entire pitch. "Trust our private ledger" is just "trust us" with extra steps — public verifiability by a resident with no account is the product's core claim (§4).

### Deployment architecture

```
Resident browser ──► Civitas web app (Next.js)
                          │
                          ▼
                   Civitas backend (API + Postgres)
                   • PII, roster, documents, session auth
                   • per-resident keys: HD-derived, custodied,
                     or ERC-4337 smart accounts w/ passkey signers
                          │
                          ▼
                   Relayer / Paymaster (gas sponsored by Civitas)
                          │
                          ▼
              Base mainnet ── CommunityFactory
                               └─ per-community suite:
                                  Roster (identity) · Ballot (voting)
                                  Ledger (spending) · Commitments
                          
              XDC Apothem ──── staging mirror (CI deploys, demos)
```

Key decisions baked into this:

- **One contract suite per community, deployed by a factory.** Clean data isolation, per-community upgrade decisions, and a community's address set is its permanent public identity.
- **Residents never hold gas or sign visible transactions.** The platform sponsors gas via a paymaster/relayer. Residents authenticate with email + passkey; their key signs under the hood.
- **Hashes on chain, content off chain.** Documents, ballot text, and PII live in Postgres/S3; the chain stores hashes and outcomes. This is also the privacy architecture (§8) — you cannot put resident PII on an immutable ledger.
- **CI pipeline:** every merge deploys to a local Hardhat network for tests and to Apothem for staging; mainnet deploys are manual, tagged, and recorded in `deployments/`.

---

## 3. Community Onboarding Flow

White-glove for the first three; the tooling built to support it becomes the self-serve wizard later.

**Step 0 — Qualify (sales call, 30 min).** Confirm: self-managed or willing-to-bypass-manager board, 50–300 units, bylaws permit or can be amended to permit electronic voting, at least one board champion. Disqualify communities mid-litigation or mid-board-war — Civitas should referee the *next* dispute, not be born into one.

**Step 1 — Pilot agreement.** One-page agreement: 12-month free pilot, board provides roster and feedback, Civitas may use the community as a (named or anonymized) case study. Includes the e-voting board resolution template (§8) — the board adopts it at their next meeting.

**Step 2 — Community setup (Civitas does this, ~1 week).** Create the community: name, governing docs on file, board roles assigned. Deploy the community's contract suite via factory. Import the unit roster from CSV (the board's existing spreadsheet — every HOA has one). Each unit gets one credential tied to the owner of record.

**Step 3 — Resident activation.** Mailed letter + email to every owner of record: "Your HOA now records votes and spending on a tamper-proof public ledger. Claim your account." Claim = click link, confirm unit, set up passkey. Target ≥60% activation before the first vote; chase stragglers with a board-signed reminder (boards have leverage platforms don't).

**Step 4 — Seed the ledger.** Board enters the current budget and last 3 months of spending, and records 3–5 standing commitments. *The platform must not be empty when residents first log in* — the first session should show them something true about their own money.

**Step 5 — First vote within 30 days of launch.** Pick a real but low-stakes ballot (budget ratification, a rule amendment). Run it, certify it, publish the verification page. This is the moment the product proves itself; everything in onboarding is sequenced backward from it.

**Step 6 — Quarterly health check.** Participation rates, spending entries/month, board satisfaction. Pilot converts to paid at month 12 (or earlier if they offer).

---

## 4. Resident UX — blockchain invisible by default, inspectable on demand

**The rule: a resident must be able to use every feature without encountering the words wallet, gas, key, token, transaction, or blockchain.** The chain appears in exactly one place — the trust layer — and only when a resident goes looking.

- **Auth:** email magic link to claim the account, passkey (Face ID / fingerprint) thereafter. The passkey is, invisibly, the signer for their on-chain identity.
- **Voting:** open ballot → read measure → tap choice → confirm → done. Confirmation screen shows a **"verified receipt"** — a short code plus "permanently recorded · cannot be altered · counted once." Behind a "How do I know?" link: the receipt's hash, the public ledger entry, and a plain-English paragraph. That link is where the blockchain lives.
- **Spending:** reads like a bank statement — date, vendor, amount, category, attached invoice. A small "✓ verified" mark on each row links to the ledger entry.
- **Commitments:** a scoreboard — what the board promised, when, current status. Color-coded, dated, with the original wording preserved verbatim (that's the point).
- **Vocabulary mapping (enforce in code review):** transaction → *record*; hash → *verification code*; wallet → *(never surfaced)*; on-chain → *permanently recorded*; block explorer → *public ledger*.
- **The skeptic's path matters as much as the simple path.** The one resident in fifty who distrusts everything is the product's best marketer the day they verify a tally independently. The public verification page (§1) must let them do it without an account.

---

## 5. Go-to-Market

**Target segment: self-managed townhome and small condo associations, 50–300 units.**

Why this segment: self-managed boards feel the record-keeping pain personally (no management company doing it for them), there's no incumbent property-management firm to displace or threaten, the decision unit is 3–5 volunteers rather than a procurement process, and 50–300 units is large enough for governance disputes to be real but small enough for one champion to drive adoption. Suburban single-family HOAs have lower engagement (less shared infrastructure → fewer fights → less perceived need); large condo towers are managed-company territory — wrong first fight.

**Geography — two-stage:**

- **First 3 communities: the founder's own metro area, which the codebase's `"CAD"` default says is Canadian — plan for Canada as the base case.** First customers come from proximity and trust, not market sizing; onboarding is white-glove (§3), and attending a board meeting in person is worth more than any market tailwind. The Canadian regulatory picture is actually *favorable*:
  - **Alberta:** condominiums are governed by the Condominium Property Act and Regulation; the 2018+ regulation amendments expressly permit electronic attendance and electronic voting at general meetings, so no bylaw amendment is needed in most corporations — a board resolution and notice suffice. Alberta also has many **self-managed condo corporations in the 50–300 unit band** (exactly our segment), and its non-condo "HOAs" (common in newer Calgary/Edmonton suburbs) run on restrictive covenants and encumbrances with almost no statutory voting constraints — lighter legal lift, though votes there bind only as far as the covenant documents say.
  - **BC:** the Strata Property Act permits electronic meetings and voting (made permanent post-2020). "Strata council" replaces "board" in all product copy for BC — terminology localization is part of the onboarding kit.
  - **Ontario:** the Condominium Act as amended authorizes electronic voting by board resolution; the Condominium Authority of Ontario (CAO) also gives us a regulator whose published guidance we can align the certification kit to.
  - In all three provinces, PIPEDA (and Alberta's PIPA) drives the PII-off-chain architecture in §8 — already designed for.
- **Scale market: Florida.** Post-Surfside legislation (SB 4-D, HB 1021 and successors) now *requires* condo associations above modest unit counts to maintain official records on a website and has put board transparency under statutory pressure with personal liability attached. Florida boards have a compliance problem Civitas happens to solve; "tamper-proof records portal that satisfies your posting obligations" is a far easier sale than "blockchain governance." Verify the current statutory thresholds during execution — this area of Florida law has been amended every session since 2022. The Canadian pilots are the proof; Florida is the volume.

**Getting the first three:**

1. **Founder network, brute force.** List every self-managed association within reach through personal connections — neighbors, family, colleagues who sit on or know a board. The first pilot is closed over coffee, not through a funnel.
2. **The disputed-vote ambulance.** Search local news and community Facebook/Nextdoor groups for associations that just had a contested election or a special-assessment fight. Their next vote is the sales moment: "run it on Civitas; nobody can dispute the count."
3. **CAI and self-managed board communities.** Community Associations Institute local chapter events, plus the surprisingly active self-managed-HOA subreddits and forums. Offer a free "governance transparency audit" (a structured review of their current record-keeping) as the door-opener; it costs a few hours and produces the pain inventory that closes the pilot.

All three pilots free for 12 months (§6) in exchange for case-study rights and references. Three references + three certified vote case studies are the entire sales kit for community #4 onward.

---

## 6. Pricing Model

**Per-unit per-month SaaS, billed annually to the association: $1.50/unit/month, $100/month minimum, billed as one annual invoice.**

### Benchmark against incumbents

Publicly reported pricing (verify current figures during execution — all of these are quote-driven and move):

| Product | Model | Reported price | Notes |
|---|---|---|---|
| AppFolio (Community Assoc.) | per-unit + high floor | ~$0.80–0.90/unit/mo, **~$280–300/mo minimum** | Full property-management suite; the minimum prices out small self-managed communities entirely |
| Condo Control | per-unit, tiered, quote-based | commonly cited ~$1–4/unit/mo | Closest comparator — Canadian (Toronto-based), strong in condos; communications/amenities focus, no integrity layer |
| Buildium (HOA) | flat base + add-ons | from ~$58–60/mo base | Aimed at managers, not boards; accounting-centric |
| TownSq | per-unit | ~$1/unit/mo reported | Engagement/communications app, often bundled by management companies |

What the benchmark says about $1.50/unit, $100 minimum:

- We sit **inside the established per-unit band** ($1–4), so the number reads as normal to any board that has shopped — no pricing education needed.
- Our **$100 minimum vs. AppFolio's ~$300** is the deliberate wedge: AppFolio's floor excludes the sub-150-unit self-managed segment that is our beachhead (§5). We are priced to win exactly the communities the incumbents price out.
- We charge a **premium over AppFolio's per-unit rate** while shipping fewer features — defensible only because we sell a different thing (vote integrity and tamper-proof records vs. management workflow), and it leaves room to *add* the workflow features (§7) without repricing.
- Against Condo Control — the competitor a Canadian board is most likely to also evaluate — we land at the bottom of their band with a differentiator they can't match. Sales positioning: *"Condo Control tells residents what the board said; Civitas proves it."*

- **Per-unit** is how this market already buys (management software, insurance, reserves are all per-door), it scales price with value and with our costs, and it translates into the only frame a board cares about: *"$18 per home per year"* — a rounding error in any HOA budget, approvable without a special assessment.
- **Billed annually** because HOAs operate on annual budgets; a monthly line item is friction, an annual line item is a budget row. Getting into the budget cycle is also the natural renewal lock-in.
- **Per-community flat pricing** is rejected: it overcharges the 50-unit pilot or undercharges the 300-unit one, and gives sales no lever.
- **Freemium is rejected:** the buyer is a board (a deliberate, slow, low-volume decision-maker), not a self-serve individual. Free tiers work when individual users pull the product into the org; HOA residents can't adopt unilaterally. Sales-led with free *pilots* (time-boxed, full-featured) gets the same risk-reversal without permanently anchoring price at zero.
- **Roadmap monetization:** dues collection (§7) adds payment-processing margin later — price the SaaS to stand alone and treat payments as upside, not subsidy.
- A 150-unit community = $2,700/year. Ten communities ≈ $27k ARR — pilot-stage honesty: the first year is about proof, not revenue. The model scales linearly with doors, and doors per sale grow as we move upmarket to managed communities.

---

## 7. "Coming Next" Roadmap — sequenced by resident value

Resident value = (how often a resident touches it) × (how much pain it removes). Sequenced on that, *not* on build difficulty — which inverts the order an engineer would pick:

**R1 — Timestamped announcements** *(ship with or immediately after MVP)*
Every resident reads announcements; "the board never told us" is the most common governance complaint, and a tamper-proof timestamp kills it. Touches every resident weekly. Also trivially cheap — the rare case where value-order and effort-order agree. (In Florida, statutory notice requirements make timestamped notice a compliance feature, not a nicety.)

**R2 — Maintenance requests** *(quarter after launch)*
The single highest-frequency resident↔HOA interaction. An immutable request log ("submitted March 3, still open June 12") gives residents the receipt they've never had and gives good boards proof of responsiveness. This is the feature that moves Civitas from "thing I use twice a year to vote" to "thing I open monthly" — the engagement backbone for everything else.

**R3 — Document storage** *(two quarters after launch)*
Governing docs, meeting minutes, budgets, contracts — hash-anchored so "which version of the bylaws was in force when?" has a provable answer. High value but lower frequency: residents pull documents when something is already wrong. In Florida it's a statutory records-posting requirement, which may justify pulling it forward to R2 for that market.

**R4 — Dues collection** *(last, deliberately)*
The highest *board* value and the biggest revenue line — and that's exactly why it goes last. It drags in payment-processor compliance, ACH failure handling, delinquency workflows, and possibly money-transmitter exposure; shipped early, a payments bug destroys the trust the platform exists to create. Ship it only after the trust layer has a year of flawless operation, and launch via a payments partner (Stripe Treasury / ACH provider), never by touching funds directly.

---

## 8. Legal & Liability

**Positioning sentence (use everywhere, including the ToS):** *Civitas is a record-keeping and vote-administration platform. It is not a property manager, a law firm, an escrow agent, or a party to any association decision.*

**Civitas is responsible for:** integrity and availability of records as entered (the core warranty — what was recorded cannot have been altered); correct one-credential-per-unit vote administration and accurate tallies of votes as cast; platform security and data protection; honest representation of what blockchain anchoring does and doesn't prove.

**Civitas is not responsible for (disclaim explicitly):** the *truth* of board-entered data (a fabricated invoice is immutably recorded as a fabricated invoice — immutability ≠ accuracy; say this plainly in the ToS *and* the marketing); the legal validity or enforceability of any vote under the association's bylaws or state law; governance outcomes and disputes between residents and boards; the board's own statutory compliance (Civitas is a tool that *helps*; the duty stays with the board).

**Structural decisions:**

- **PII never on chain.** Names, units, addresses, ballots-as-cast live off-chain under normal data-protection control (deletable, correctable); the chain holds only hashes and aggregates. This is the only architecture compatible with privacy law (PIPEDA/state privacy acts) given an immutable ledger — an on-chain mistake with PII in it cannot be unmade.
- **E-voting validity is statute-by-statute.** The launch jurisdictions are covered: Alberta's Condominium Property Regulation expressly permits electronic voting (board resolution + proper notice), BC's Strata Property Act permits electronic meetings and voting, Ontario's Condominium Act authorizes it by board resolution, and FL §718.128 permits it with resident written consent. Onboarding (§3) captures the resolution and the consent. Non-condo covenant-based HOAs (common in Alberta suburbs) are governed by their own documents rather than statute — screen those documents during qualification (§3 Step 0). See "biggest barrier" below.
- **Ballot secrecy:** individual votes are never publicly linkable to units — on-chain receipts commit to the ballot without revealing it (drives the CivicVote redesign in the preamble).
- **Before first paid deployment:** ToS + privacy policy drafted by an actual lawyer (HOA-law familiarity), E&O/tech liability insurance, and an incident-response commitment in the pilot agreement (what Civitas does if a tally is challenged: full evidence export within 48h).

---

## ⚠️ The single biggest adoption barrier — and the fix

**Barrier: legal defensibility of the vote.** Not crypto-phobia (§4's UX erases that) and not price (§6 makes it a rounding error). The killer objection arrives in week one of every board conversation, usually from the board's most careful member: *"If a recall election run on Civitas is challenged, does it hold up under our bylaws and state law?"* Volunteer boards are personally liability-averse above all else; a maybe here is a no. And the failure mode is existential — one contested Civitas election overturned in court ends the company.

**Solution: ship the "Dual-Record Certification Kit" as a launch feature, not an afterthought.** Make the blockchain the *integrity layer* while the legal instrument remains the paper artifact every statute already recognizes:

1. **Statute-compliant artifacts, auto-generated.** Every Civitas vote produces, at certification, the exact records the local statute requires for a traditional vote: certified tally report, per-unit participation register, individual ballot records (sealed), and a notarization-ready certification page — each stamped with its on-chain verification hash. If challenged, the board hands a court a familiar paper record that happens to be cryptographically un-forgeable, instead of asking a judge to evaluate a blockchain.
2. **Per-jurisdiction adoption kit.** For each launch jurisdiction (founder's home province/state first, then Florida): a template board resolution authorizing electronic voting under the applicable statute, a resident e-consent flow built into account claiming (§3), and a one-page legal memo from retained local counsel that the board can forward to *their* counsel. The memo is the sales document; boards don't want to be the first lawyer to think about this.
3. **The challenge guarantee in the pilot agreement.** If any Civitas-administered vote is formally challenged, Civitas delivers the complete evidence package within 48 hours and makes an expert available. This converts the board's worst fear into a feature: *you are more defensible in a dispute on Civitas than on paper.*

This reframes the entire pitch. Civitas doesn't ask boards to bet their liability on a new technology — it sells them a *stronger version of the records they're already legally required to keep.* The blockchain stops being the product and becomes the warranty.

---

## Execution order for Sonnet 4.6

1. Rewrite the contract suite for the HOA domain with role-based access control and sealed-tally voting; add the `CommunityFactory`; keep Hardhat tests at parity (the four existing test files are the template).
2. Stand up the backend (Postgres, roster, auth, relayer/paymaster integration) and the resident web app per §4's vocabulary rules.
3. Build the board admin console and onboarding tooling (§3 steps 2–4) — CSV roster import, budget seeding, ballot creation.
4. Build the certification kit (§ barrier): tally PDF generation with on-chain hashes, e-consent capture, evidence export.
5. Deploy to Base mainnet via tagged release; mirror to Apothem for staging; record in `deployments/`.
6. Public verification page last before launch — it depends on everything above.

Items 1–2 gate everything; 3–4 can proceed in parallel once contract interfaces freeze.
