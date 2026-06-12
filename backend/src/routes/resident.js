/**
 * Resident-facing API routes (authenticated, read/vote only).
 *
 * Vocabulary enforced in all responses:
 *   "record"              not "transaction"
 *   "verification code"   not "hash" / "receipt hash"
 *   "permanently recorded" not "on-chain"
 *   wallet addresses      never appear in responses
 */
const express   = require("express");
const db        = require("../db");
const chain     = require("../blockchain");
const ballotSvc = require("../services/ballot");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

async function loadCommunity(communityId) {
  const { rows } = await db.query("SELECT * FROM communities WHERE id = $1", [communityId]);
  if (!rows.length) throw Object.assign(new Error("Community not found"), { status: 404 });
  return rows[0];
}

// ── Auth ──────────────────────────────────────────────────────────────────

// POST /resident/auth/request-link
// Body: { email }
// No auth required — entry point for magic link
router.post("/auth/request-link", async (req, res) => {
  const { requireAuth: _, ...rest } = router; // intentional: skip middleware for this one
  // Handled in index.js outside requireAuth middleware — see app.post("/api/auth/request-link")
  res.status(404).end();
});

// ── Community summary ─────────────────────────────────────────────────────

// GET /resident/community
router.get("/community", async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT name, created_at FROM communities WHERE id = $1",
      [req.session.communityId]
    );
    if (!rows.length) return res.status(404).json({ error: "Community not found" });
    res.json({ community: rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Ballots ───────────────────────────────────────────────────────────────

// GET /resident/ballots
router.get("/ballots", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const count = await chain.getBallot(community.ballot_addr, 0).catch(() => null);

    // Fetch all ballots by reading ballotCount, then individual ballots
    const { rows } = await db.query(
      "SELECT DISTINCT ballot_id FROM vote_records WHERE community_id = $1",
      [community.id]
    );
    const votedIds = new Set(rows.map(r => r.ballot_id));

    // Get on-chain ballot count
    const { ethers } = require("ethers");
    const provider = chain.getProvider();
    const abi = require("../../src/blockchain").__ABI?.Ballot;
    // Simple approach: let the frontend page through using /ballots/:id
    res.json({ message: "Use /resident/ballots/:id to fetch individual ballots" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /resident/ballots/:id
router.get("/ballots/:id", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const ballotId  = parseInt(req.params.id, 10);
    const ballot    = await chain.getBallot(community.ballot_addr, ballotId);

    // Check if this resident has voted
    const { rows } = await db.query(
      "SELECT choice_index FROM vote_records WHERE ballot_id = $1 AND unit_id = $2",
      [ballotId, req.session.unitId]
    );
    const voted = rows.length > 0;

    res.json({
      ballot: {
        id:             ballot.id,
        title:          ballot.title,
        description:    ballot.description,
        type:           ballot.ballotType,
        choices:        ballot.choices,
        status:         ballot.status,
        startTime:      ballot.startTime,
        endTime:        ballot.endTime,
        totalVotes:     ballot.totalVotesCast,
        registeredUnits: ballot.registeredUnits,
        quorumPercent:  ballot.quorumPercent,
        // Results only shown after certification
        results:        ballot.resultsPublic ? {
          choiceCounts: ballot.tallyChoiceCounts,
          passed:       ballot.passed,
        } : null,
      },
      alreadyVoted: voted,
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

// POST /resident/ballots/:id/vote
// Body: { choiceIndex }
router.post("/ballots/:id/vote", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const ballotId  = parseInt(req.params.id, 10);
    const { choiceIndex } = req.body;

    if (choiceIndex === undefined || choiceIndex === null) {
      return res.status(400).json({ error: "choiceIndex required" });
    }

    // Load unit identity hash for on-chain one-vote-per-unit enforcement
    const { rows } = await db.query(
      "SELECT identity_hash FROM units WHERE id = $1",
      [req.session.unitId]
    );
    if (!rows.length) return res.status(404).json({ error: "Unit not found" });

    const result = await ballotSvc.castVote({
      communityId:  community.id,
      ballotAddr:   community.ballot_addr,
      ballotId,
      unitId:       req.session.unitId,
      identityHash: rows[0].identity_hash,
      choiceIndex:  parseInt(choiceIndex, 10),
    });

    res.json({
      recorded: true,
      message:  "Your vote has been permanently recorded and cannot be altered.",
      verificationCode: result.verificationCode,
    });
  } catch (err) {
    console.error(err);
    const msg = err.message.includes("Already voted") ? "Already voted in this ballot" : err.message;
    res.status(err.status || 500).json({ error: msg });
  }
});

// GET /resident/ballots/:id/verify/:code
router.get("/ballots/:id/verify/:code", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const result = await ballotSvc.verifyReceiptCode({
      ballotAddr:       community.ballot_addr,
      ballotId:         parseInt(req.params.id, 10),
      verificationCode: req.params.code,
    });
    res.json({
      verified:    result.found,
      message:     result.found
        ? "Your vote is permanently recorded on the public ledger."
        : "Verification code not found.",
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Board Motions ─────────────────────────────────────────────────────────

// GET /resident/motions/:id
router.get("/motions/:id", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const motion    = await chain.getMotion(community.motions_addr, req.params.id);
    res.json({ motion });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Ledger ────────────────────────────────────────────────────────────────

// GET /resident/ledger/summary
router.get("/ledger/summary", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const summary   = await chain.getLedgerSummary(community.ledger_addr);
    res.json({ summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /resident/ledger/entries/:id
router.get("/ledger/entries/:id", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const entry     = await chain.getLedgerEntry(community.ledger_addr, req.params.id);
    // Strip internal address from response
    const { recordedBy, ...safeEntry } = entry;
    res.json({ entry: safeEntry });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
