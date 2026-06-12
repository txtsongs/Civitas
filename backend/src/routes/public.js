/**
 * Public verification API — no authentication required.
 * These routes power the public verification page that lets anyone
 * (including non-residents, prospective buyers) verify records on-chain.
 *
 * No PII is returned. Wallet addresses and tx hashes are exposed here
 * because this is the one place where the blockchain IS the product.
 */
const express = require("express");
const db      = require("../db");
const chain   = require("../blockchain");

const router = express.Router();

// GET /verify/community/:id
// Public summary of a community's on-chain record
router.get("/community/:id", async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT id, chain_id, name, network, roster_addr, motions_addr, ledger_addr, ballot_addr FROM communities WHERE id = $1",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Community not found" });

    const c = rows[0];
    const summary = await chain.getLedgerSummary(c.ledger_addr);

    res.json({
      community: {
        name:          c.name,
        network:       c.network,
        chainId:       c.chain_id,
        contractAddresses: {
          roster:  c.roster_addr,
          motions: c.motions_addr,
          ledger:  c.ledger_addr,
          ballot:  c.ballot_addr,
        },
      },
      ledger: summary,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /verify/community/:communityId/ballot/:ballotId
// Verify a ballot's tally — public, no auth
router.get("/community/:communityId/ballot/:ballotId", async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT ballot_addr FROM communities WHERE id = $1",
      [req.params.communityId]
    );
    if (!rows.length) return res.status(404).json({ error: "Community not found" });

    const ballot = await chain.getBallot(rows[0].ballot_addr, req.params.ballotId);
    if (!ballot.resultsPublic) {
      return res.json({
        ballot: { id: ballot.id, title: ballot.title, status: ballot.status },
        message: "Results are not yet published for this ballot.",
      });
    }

    // Get on-chain receipt hashes — proof the votes are there
    const { ethers } = require("ethers");
    const { rows: certRows } = await db.query(
      "SELECT tally_hash, certified_at FROM ballot_certifications WHERE ballot_id = $1 AND community_id = $2",
      [req.params.ballotId, req.params.communityId]
    );

    res.json({
      ballot: {
        id:           ballot.id,
        title:        ballot.title,
        choices:      ballot.choices,
        status:       ballot.status,
        totalVotes:   ballot.totalVotesCast,
        registeredUnits: ballot.registeredUnits,
        quorumPercent: ballot.quorumPercent,
        passed:       ballot.passed,
        results:      ballot.choices.map((choice, i) => ({
          choice,
          votes:      ballot.tallyChoiceCounts?.[i] ?? 0,
          percentage: ballot.totalVotesCast
            ? Math.round(((ballot.tallyChoiceCounts?.[i] ?? 0) / ballot.totalVotesCast) * 100)
            : 0,
        })),
      },
      verification: certRows[0] ? {
        tallyHash:   certRows[0].tally_hash,
        certifiedAt: certRows[0].certified_at,
        explanation: "The tally hash is a cryptographic fingerprint of all vote receipts. Anyone can re-verify it by hashing the published receipt list and comparing.",
      } : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /verify/community/:communityId/motion/:motionId
router.get("/community/:communityId/motion/:motionId", async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT motions_addr FROM communities WHERE id = $1",
      [req.params.communityId]
    );
    if (!rows.length) return res.status(404).json({ error: "Community not found" });

    const motion = await chain.getMotion(rows[0].motions_addr, req.params.motionId);
    res.json({ motion });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /verify/community/:communityId/ledger/:entryId
router.get("/community/:communityId/ledger/:entryId", async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT ledger_addr FROM communities WHERE id = $1",
      [req.params.communityId]
    );
    if (!rows.length) return res.status(404).json({ error: "Community not found" });

    const entry = await chain.getLedgerEntry(rows[0].ledger_addr, req.params.entryId);
    // Public endpoint — include the recordedBy address (it's the relayer, not a resident)
    res.json({ entry });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
