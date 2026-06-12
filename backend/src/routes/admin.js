/**
 * Admin (board-facing) API routes.
 * All routes require BOARD_ROLE session.
 *
 * Vocabulary: "record" not "transaction", "verification code" not "hash",
 * "permanently recorded" not "on-chain". This file is backend only; the
 * client enforces the vocabulary rules.
 */
const express   = require("express");
const db        = require("../db");
const chain     = require("../blockchain");
const ballotSvc = require("../services/ballot");
const { requireBoard } = require("../middleware/auth");

const router = express.Router();
router.use(requireBoard);

// ── Helper: load community contracts ──────────────────────────────────────

async function loadCommunity(communityId) {
  const { rows } = await db.query(
    "SELECT * FROM communities WHERE id = $1",
    [communityId]
  );
  if (!rows.length) throw Object.assign(new Error("Community not found"), { status: 404 });
  return rows[0];
}

// ── Unit Roster ───────────────────────────────────────────────────────────

// POST /admin/roster/enroll
// Body: { unitNumber, ownerName, ownerEmail }
router.post("/roster/enroll", async (req, res) => {
  try {
    const { communityId } = req.session;
    const { unitNumber, ownerName, ownerEmail } = req.body;
    if (!unitNumber || !ownerName || !ownerEmail) {
      return res.status(400).json({ error: "unitNumber, ownerName, ownerEmail required" });
    }

    const community = await loadCommunity(communityId);

    // Derive identityHash from communityId + unitNumber + a stable salt (DB insert)
    const crypto = require("crypto");
    const { ethers } = require("ethers");
    const salt = crypto.randomBytes(16).toString("hex");
    const identityHash = ethers.keccak256(
      ethers.toUtf8Bytes(`${communityId}:${unitNumber}:${salt}`)
    );

    // Persist off-chain first
    await db.query(
      `INSERT INTO units (community_id, unit_number, owner_name, owner_email, identity_hash, activated)
       VALUES ($1, $2, $3, $4, $5, false)`,
      [communityId, unitNumber, ownerName, ownerEmail.toLowerCase(), identityHash]
    );

    // Enroll on-chain
    await chain.enrollUnit(community.roster_addr, unitNumber, identityHash);

    await db.query(
      "UPDATE units SET enrolled_on_chain = true WHERE community_id = $1 AND unit_number = $2",
      [communityId, unitNumber]
    );

    res.json({ enrolled: true, unitNumber });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

// GET /admin/roster
router.get("/roster", async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT unit_number, owner_name, owner_email, enrolled_on_chain, activated, created_at
       FROM units WHERE community_id = $1 ORDER BY unit_number`,
      [req.session.communityId]
    );
    res.json({ units: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Board Motions ─────────────────────────────────────────────────────────

// POST /admin/motions
router.post("/motions", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const { title, motionText, category, mover, deadline, evidenceHash } = req.body;
    if (!title || !motionText) {
      return res.status(400).json({ error: "title and motionText required" });
    }

    const result = await chain.recordMotion(community.motions_addr, {
      title, motionText, category: category || "General",
      mover: mover || "", deadline, evidenceHash
    });
    res.json({ motionId: result.motionId, recorded: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /admin/motions/:id/status
router.patch("/motions/:id/status", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const STATUS_MAP = { Proposed: 0, Adopted: 1, InProgress: 2, Fulfilled: 3, Failed: 4 };
    const { status, evidenceHash } = req.body;
    const statusCode = STATUS_MAP[status];
    if (statusCode === undefined) {
      return res.status(400).json({ error: `Invalid status. Valid: ${Object.keys(STATUS_MAP).join(", ")}` });
    }
    await chain.updateMotionStatus(community.motions_addr, req.params.id, statusCode, evidenceHash);
    res.json({ updated: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ── Ledger ────────────────────────────────────────────────────────────────

// POST /admin/ledger/entries
router.post("/ledger/entries", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const { entryType, category, description, amountCents, vendor, documentHash, periodStart, periodEnd } = req.body;
    if (!category || !description || !amountCents) {
      return res.status(400).json({ error: "category, description, amountCents required" });
    }
    const typeCode = entryType === "Budget" ? 0 : 1;
    const result = await chain.recordLedgerEntry(community.ledger_addr, {
      entryType: typeCode, category, description,
      amountCents, vendor, documentHash, periodStart, periodEnd
    });
    res.json({ entryId: result.entryId, recorded: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ── Ballots ───────────────────────────────────────────────────────────────

// POST /admin/ballots
router.post("/ballots", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const { rows: units } = await db.query(
      "SELECT COUNT(*) AS count FROM units WHERE community_id = $1 AND enrolled_on_chain = true",
      [community.id]
    );
    const registeredUnits = parseInt(units[0].count, 10);

    const TYPES = { BoardElection: 0, BudgetApproval: 1, RuleChange: 2, General: 3 };
    const { title, description, ballotType, choices, startTime, endTime, quorumPercent, passThreshold } = req.body;

    if (!title || !choices?.length || !startTime || !endTime) {
      return res.status(400).json({ error: "title, choices, startTime, endTime required" });
    }

    const result = await chain.createBallot(community.ballot_addr, {
      title, description: description || "",
      ballotType: TYPES[ballotType] ?? 3,
      choices, startTime, endTime,
      registeredUnits,
      quorumPercent: quorumPercent ?? 30,
      passThreshold: passThreshold ?? 50,
    });

    await chain.openBallot(community.ballot_addr, result.ballotId);

    res.json({ ballotId: result.ballotId, created: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// POST /admin/ballots/:id/close-and-certify
router.post("/ballots/:id/close-and-certify", async (req, res) => {
  try {
    const community = await loadCommunity(req.session.communityId);
    const ballotId  = parseInt(req.params.id, 10);

    // Close the ballot on-chain
    await chain.closeBallot(community.ballot_addr, ballotId);

    // Get ballot to know how many choices
    const ballot = await chain.getBallot(community.ballot_addr, ballotId);

    // Compute tally from DB records and certify
    const result = await ballotSvc.tallyAndCertify({
      ballotAddr: community.ballot_addr,
      ballotId,
      communityId: community.id,
      choiceCount: ballot.choices.length,
    });

    res.json({ certified: true, passed: result.passed, counts: result.counts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
