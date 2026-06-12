/**
 * Blockchain abstraction layer.
 *
 * All ethers.js usage is contained here. Routes and services call these
 * functions and receive plain objects — no wallet addresses, tx hashes, or
 * block numbers are forwarded to API responses unless explicitly requested
 * (e.g. the public verification endpoint).
 */
const { ethers } = require("ethers");
const path = require("path");
const fs   = require("fs");

// ── Provider & relayer wallet ─────────────────────────────────────────────

let _provider;
let _relayer;

function getProvider() {
  if (!_provider) {
    _provider = new ethers.JsonRpcProvider(process.env.RPC_URL || process.env.BASE_RPC_URL);
  }
  return _provider;
}

function getRelayer() {
  if (!_relayer) {
    if (!process.env.RELAYER_PRIVATE_KEY) throw new Error("RELAYER_PRIVATE_KEY not set");
    _relayer = new ethers.Wallet(process.env.RELAYER_PRIVATE_KEY, getProvider());
  }
  return _relayer;
}

// ── ABI loading ───────────────────────────────────────────────────────────

const ARTIFACTS_DIR = path.join(__dirname, "../../artifacts/contracts");

function loadAbi(contractName) {
  const p = path.join(ARTIFACTS_DIR, `${contractName}.sol`, `${contractName}.json`);
  return JSON.parse(fs.readFileSync(p, "utf8")).abi;
}

const ABI = {
  UnitRoster:   loadAbi("UnitRoster"),
  BoardMotions: loadAbi("BoardMotions"),
  Ledger:       loadAbi("Ledger"),
  Ballot:       loadAbi("Ballot"),
};

// ── Contract accessors ────────────────────────────────────────────────────

function rosterContract(address, signer) {
  return new ethers.Contract(address, ABI.UnitRoster, signer || getProvider());
}
function motionsContract(address, signer) {
  return new ethers.Contract(address, ABI.BoardMotions, signer || getProvider());
}
function ledgerContract(address, signer) {
  return new ethers.Contract(address, ABI.Ledger, signer || getProvider());
}
function ballotContract(address, signer) {
  return new ethers.Contract(address, ABI.Ballot, signer || getProvider());
}

// ── UnitRoster ────────────────────────────────────────────────────────────

async function enrollUnit(rosterAddr, unitNumber, identityHash) {
  const relayer = getRelayer();
  const contract = rosterContract(rosterAddr, relayer);
  const tx = await contract.enrollUnit(unitNumber, identityHash);
  await tx.wait();
  return { enrolled: true };
}

async function isUnitEnrolled(rosterAddr, identityHash) {
  return rosterContract(rosterAddr).isEnrolled(identityHash);
}

// ── BoardMotions ──────────────────────────────────────────────────────────

async function recordMotion(motionsAddr, { title, motionText, category, mover, deadline, evidenceHash }) {
  const relayer = getRelayer();
  const contract = motionsContract(motionsAddr, relayer);
  const tx = await contract.recordMotion(
    title, motionText, category, mover,
    BigInt(deadline || 0),
    evidenceHash || ""
  );
  const receipt = await tx.wait();
  const event = receipt.logs
    .map(l => { try { return contract.interface.parseLog(l); } catch { return null; } })
    .find(e => e?.name === "MotionRecorded");
  return { motionId: Number(event?.args?.id ?? 0) };
}

async function updateMotionStatus(motionsAddr, motionId, newStatus, evidenceHash) {
  const relayer = getRelayer();
  const contract = motionsContract(motionsAddr, relayer);
  const tx = await contract.updateStatus(motionId, newStatus, evidenceHash || "");
  await tx.wait();
  return { updated: true };
}

async function getMotion(motionsAddr, motionId) {
  const raw = await motionsContract(motionsAddr).getMotion(motionId);
  return normalizeMotion(raw);
}

// ── Ledger ────────────────────────────────────────────────────────────────

async function recordLedgerEntry(ledgerAddr, entry) {
  const relayer = getRelayer();
  const contract = ledgerContract(ledgerAddr, relayer);
  const tx = await contract.recordEntry(
    entry.entryType,     // 0=Budget, 1=Expenditure
    entry.category,
    entry.description,
    BigInt(entry.amountCents),
    entry.vendor || "",
    entry.documentHash || "",
    BigInt(entry.periodStart || 0),
    BigInt(entry.periodEnd   || 0)
  );
  const receipt = await tx.wait();
  const event = receipt.logs
    .map(l => { try { return contract.interface.parseLog(l); } catch { return null; } })
    .find(e => e?.name === "EntryRecorded");
  return { entryId: Number(event?.args?.id ?? 0) };
}

async function getLedgerEntry(ledgerAddr, entryId) {
  const raw = await ledgerContract(ledgerAddr).getEntry(entryId);
  return normalizeLedgerEntry(raw);
}

async function getLedgerSummary(ledgerAddr) {
  const contract = ledgerContract(ledgerAddr);
  const [count, budgeted, spent] = await Promise.all([
    contract.entryCount(),
    contract.totalBudgetedCents(),
    contract.totalSpentCents(),
  ]);
  return {
    entryCount:         Number(count),
    totalBudgetedCents: Number(budgeted),
    totalSpentCents:    Number(spent),
  };
}

// ── Ballot ────────────────────────────────────────────────────────────────

async function createBallot(ballotAddr, params) {
  const relayer = getRelayer();
  const contract = ballotContract(ballotAddr, relayer);
  const tx = await contract.createBallot(
    params.title,
    params.description,
    params.ballotType,
    params.choices,
    BigInt(params.startTime),
    BigInt(params.endTime),
    BigInt(params.registeredUnits),
    BigInt(params.quorumPercent),
    BigInt(params.passThreshold)
  );
  const receipt = await tx.wait();
  const event = receipt.logs
    .map(l => { try { return contract.interface.parseLog(l); } catch { return null; } })
    .find(e => e?.name === "BallotCreated");
  return { ballotId: Number(event?.args?.id ?? 0) };
}

async function openBallot(ballotAddr, ballotId) {
  const relayer = getRelayer();
  await (await ballotContract(ballotAddr, relayer).openBallot(ballotId)).wait();
  return { opened: true };
}

/**
 * Cast a sealed vote on behalf of an authenticated resident.
 * @param {string} unitHash      - keccak256(identityHash) of the unit
 * @param {string} receiptHash   - keccak256(secret) — commitment; secret stored off-chain only
 */
async function castVote(ballotAddr, ballotId, unitHash, receiptHash) {
  const relayer = getRelayer();
  const tx = await ballotContract(ballotAddr, relayer).castVote(ballotId, unitHash, receiptHash);
  await tx.wait();
  return { recorded: true };
}

async function closeBallot(ballotAddr, ballotId) {
  const relayer = getRelayer();
  await (await ballotContract(ballotAddr, relayer).closeBallot(ballotId)).wait();
  return { closed: true };
}

async function recordTally(ballotAddr, ballotId, choiceCounts, tallyHash) {
  const relayer = getRelayer();
  const tx = await ballotContract(ballotAddr, relayer).recordTally(
    ballotId,
    choiceCounts.map(BigInt),
    tallyHash
  );
  await tx.wait();
  return { tallied: true };
}

async function certifyBallot(ballotAddr, ballotId) {
  const relayer = getRelayer();
  await (await ballotContract(ballotAddr, relayer).certifyBallot(ballotId)).wait();
  const b = await ballotContract(ballotAddr).getBallot(ballotId);
  return { certified: true, passed: b.passed };
}

async function getBallot(ballotAddr, ballotId) {
  const raw = await ballotContract(ballotAddr).getBallot(ballotId);
  return normalizeBallot(raw);
}

async function verifyReceipt(ballotAddr, ballotId, receiptHash) {
  return ballotContract(ballotAddr).verifyReceipt(ballotId, receiptHash);
}

// ── Normalizers (BigInt → JSON-safe) ─────────────────────────────────────

function normalizeMotion(raw) {
  const STATUSES = ["Proposed", "Adopted", "InProgress", "Fulfilled", "Failed"];
  return {
    id:           Number(raw.id),
    title:        raw.title,
    motionText:   raw.motionText,
    category:     raw.category,
    mover:        raw.mover,
    recordedAt:   Number(raw.recordedAt),
    deadline:     Number(raw.deadline),
    evidenceHash: raw.evidenceHash,
    status:       STATUSES[Number(raw.status)] ?? "Unknown",
  };
}

function normalizeLedgerEntry(raw) {
  return {
    id:           Number(raw.id),
    entryType:    Number(raw.entryType) === 0 ? "Budget" : "Expenditure",
    category:     raw.category,
    description:  raw.description,
    amountCents:  Number(raw.amountCents),
    vendor:       raw.vendor,
    documentHash: raw.documentHash,
    recordedBy:   raw.recordedBy,
    recordedAt:   Number(raw.recordedAt),
    periodStart:  Number(raw.periodStart),
    periodEnd:    Number(raw.periodEnd),
  };
}

function normalizeBallot(raw) {
  const STATUSES = ["Setup", "Active", "Closed", "Tallied", "Certified"];
  const TYPES    = ["BoardElection", "BudgetApproval", "RuleChange", "General"];
  return {
    id:             Number(raw.id),
    title:          raw.title,
    description:    raw.description,
    ballotType:     TYPES[Number(raw.ballotType)] ?? "General",
    choices:        [...raw.choices],
    startTime:      Number(raw.startTime),
    endTime:        Number(raw.endTime),
    registeredUnits: Number(raw.registeredUnits),
    quorumPercent:  Number(raw.quorumPercent),
    passThreshold:  Number(raw.passThreshold),
    totalVotesCast: Number(raw.totalVotesCast),
    status:         STATUSES[Number(raw.status)] ?? "Unknown",
    resultsPublic:  raw.resultsPublic,
    passed:         raw.passed,
    tallyChoiceCounts: raw.resultsPublic
      ? raw.tallyChoiceCounts.map(Number)
      : null,
  };
}

module.exports = {
  getProvider,
  // UnitRoster
  enrollUnit,
  isUnitEnrolled,
  // BoardMotions
  recordMotion,
  updateMotionStatus,
  getMotion,
  // Ledger
  recordLedgerEntry,
  getLedgerEntry,
  getLedgerSummary,
  // Ballot
  createBallot,
  openBallot,
  castVote,
  closeBallot,
  recordTally,
  certifyBallot,
  getBallot,
  verifyReceipt,
};
