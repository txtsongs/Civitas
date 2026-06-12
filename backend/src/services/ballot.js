/**
 * Ballot service — vote casting, tally, and receipt verification.
 *
 * The key abstraction: residents submit "I vote for option X" through the API.
 * The service generates a random secret, stores (unit → secret, choiceIndex) in
 * the DB, and submits keccak256(secret) on-chain. The resident gets back a
 * short "verification code" (first 12 hex chars of the receipt hash) — never
 * a transaction hash or wallet address.
 */
const crypto     = require("crypto");
const { ethers } = require("ethers");
const db         = require("../db");
const chain      = require("../blockchain");

/**
 * Cast a vote on behalf of an authenticated resident.
 * @param {object} opts
 * @param {number} opts.communityId
 * @param {string} opts.ballotAddr   - on-chain contract address
 * @param {number} opts.ballotId
 * @param {number} opts.unitId       - DB unit id
 * @param {string} opts.identityHash - keccak256 of off-chain PII (unit's on-chain identity)
 * @param {number} opts.choiceIndex
 * @returns {{ verificationCode: string }} - resident-facing receipt
 */
async function castVote({ communityId, ballotAddr, ballotId, unitId, identityHash, choiceIndex }) {
  // Check not already voted (optimistic DB check before chain call)
  const { rows: existing } = await db.query(
    "SELECT id FROM vote_records WHERE ballot_id = $1 AND unit_id = $2",
    [ballotId, unitId]
  );
  if (existing.length) throw new Error("Already voted in this ballot");

  // Generate a random secret; hash it for the on-chain commitment
  const secret      = crypto.randomBytes(32).toString("hex");
  const receiptHash = ethers.keccak256(ethers.toUtf8Bytes(secret));
  const unitHash    = identityHash; // already keccak256

  // Submit sealed vote to chain
  await chain.castVote(ballotAddr, ballotId, unitHash, receiptHash);

  // Persist (secret, choiceIndex) off-chain AFTER chain confirms
  await db.query(
    `INSERT INTO vote_records
       (ballot_id, community_id, unit_id, receipt_hash, choice_index)
     VALUES ($1, $2, $3, $4, $5)`,
    [ballotId, communityId, unitId, receiptHash, choiceIndex]
  );

  // Return a short code — never the full receipt hash in the primary response
  const verificationCode = receiptHash.slice(2, 14).toUpperCase();
  return { verificationCode, recorded: true };
}

/**
 * Compute and submit the tally after a ballot is closed.
 * Reads vote records from DB, sums by choiceIndex, computes tally hash,
 * submits to chain, then certifies.
 */
async function tallyAndCertify({ ballotAddr, ballotId, communityId, choiceCount }) {
  const { rows } = await db.query(
    "SELECT choice_index, receipt_hash FROM vote_records WHERE ballot_id = $1 AND community_id = $2 ORDER BY id",
    [ballotId, communityId]
  );

  const counts = new Array(choiceCount).fill(0);
  for (const row of rows) {
    if (row.choice_index < choiceCount) counts[row.choice_index]++;
  }

  // Tally hash: keccak256 of all receipt hashes sorted (publicly recomputable)
  const sortedHashes = rows.map(r => r.receipt_hash).sort();
  const tallyHash = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(["bytes32[]"], [sortedHashes])
  );

  await chain.recordTally(ballotAddr, ballotId, counts, tallyHash);
  const result = await chain.certifyBallot(ballotAddr, ballotId);

  await db.query(
    `INSERT INTO ballot_certifications (ballot_id, community_id, tally_hash)
     VALUES ($1, $2, $3)`,
    [ballotId, communityId, tallyHash]
  );

  return { counts, tallyHash, passed: result.passed };
}

/**
 * Verify a resident's receipt code against the chain.
 * The resident gets a 12-char code; we look up the full receiptHash from DB,
 * then check it against the chain.
 */
async function verifyReceiptCode({ ballotAddr, ballotId, verificationCode }) {
  const prefix = "0x" + verificationCode.toLowerCase();
  const { rows } = await db.query(
    "SELECT receipt_hash FROM vote_records WHERE ballot_id = $1 AND LOWER(receipt_hash) LIKE $2",
    [ballotId, `${prefix}%`]
  );
  if (!rows.length) return { found: false };

  const onChain = await chain.verifyReceipt(ballotAddr, ballotId, rows[0].receipt_hash);
  return { found: onChain, verificationCode };
}

module.exports = { castVote, tallyAndCertify, verifyReceiptCode };
