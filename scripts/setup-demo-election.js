const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

// Creates a demo election on the deployed CivicVote contract.
// Outputs the election ID so it can be hardcoded into frontend/src/config.js.

async function main() {
  const addressBook = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "..", "deployments", `${hre.network.name}.json`),
      "utf8"
    )
  );

  const [signer] = await hre.ethers.getSigners();
  const balance = await hre.ethers.provider.getBalance(signer.address);
  const chainNow = (await hre.ethers.provider.getBlock("latest")).timestamp;

  console.log("===========================================");
  console.log("Civitas — Demo Election Setup");
  console.log("===========================================");
  console.log(`Network:   ${hre.network.name}`);
  console.log(`Signer:    ${signer.address}`);
  console.log(`Balance:   ${hre.ethers.formatEther(balance)} TXDC`);
  console.log(`Chain ts:  ${chainNow}`);

  const civicVote = await hre.ethers.getContractAt(
    "CivicVote",
    addressBook.contracts.CivicVote
  );

  // Check if an active election already exists so we don't create duplicates.
  const existingCount = await civicVote.electionCount();
  console.log(`\nExisting election count: ${existingCount}`);
  for (let i = 1n; i <= existingCount; i++) {
    const e = await civicVote.getElection(i);
    const statusNames = ["Setup", "Active", "Closed", "Tallied", "Certified"];
    const votingOpen = Number(e.status) === 1 &&
      BigInt(chainNow) >= e.startTime &&
      BigInt(chainNow) <= e.endTime;
    console.log(`  Election ${i}: "${e.title}" — ${statusNames[Number(e.status)]}${votingOpen ? " (voting open)" : ""}`);
    if (votingOpen) {
      console.log(`\n  A live election already exists at ID ${i}.`);
      console.log(`  Re-running setup is unnecessary. Use election ID: ${i}`);
      console.log("===========================================");
      return;
    }
  }

  // Start 2 minutes from now — enough time to mine setup transactions.
  // End 30 days from now — long enough for a board demo.
  const startTime = chainNow + 120;
  const endTime = chainNow + 30 * 24 * 60 * 60;

  console.log(`\nCreating election...`);
  console.log(`  startTime: ${startTime} (chain ts + 120s)`);
  console.log(`  endTime:   ${endTime} (chain ts + 30 days)`);

  let tx, rcpt;

  tx = await civicVote.createElection(
    "2026 Board of Directors Election",
    "Civitas Demonstration Community",
    "Board of Directors",
    startTime,
    endTime,
    50
  );
  console.log(`  createElection tx: ${tx.hash}`);
  rcpt = await tx.wait();
  const electionId = await civicVote.electionCount();
  console.log(`  confirmed in block ${rcpt.blockNumber} — election ID: ${electionId}`);

  const candidates = [
    {
      name: "Sarah Chen",
      party: "Resident Independent",
      platform: "Lower maintenance fees and transparent monthly budget reports",
    },
    {
      name: "Marcus Webb",
      party: "Resident Independent",
      platform: "Property improvements and expanded community programming",
    },
  ];

  for (const c of candidates) {
    console.log(`\nAdding candidate: ${c.name}`);
    tx = await civicVote.addCandidate(electionId, c.name, c.party, c.platform);
    console.log(`  tx: ${tx.hash}`);
    rcpt = await tx.wait();
    console.log(`  confirmed in block ${rcpt.blockNumber}`);
  }

  console.log(`\nOpening election ${electionId}...`);
  tx = await civicVote.openElection(electionId);
  console.log(`  tx: ${tx.hash}`);
  rcpt = await tx.wait();
  console.log(`  confirmed in block ${rcpt.blockNumber}`);
  console.log(`  Status set to Active.`);

  // Wait for chain timestamp to pass startTime so voting is immediately possible.
  console.log(`\nWaiting for voting window to open (chain ts must reach ${startTime})...`);
  let current = (await hre.ethers.provider.getBlock("latest")).timestamp;
  let attempts = 0;
  while (current < startTime) {
    attempts++;
    if (attempts > 30) {
      throw new Error(`Chain did not advance past startTime after 30 attempts.`);
    }
    const wait = Math.max(5, startTime - current + 5);
    console.log(`  chain ts ${current}, waiting ${wait}s...`);
    await new Promise((r) => setTimeout(r, wait * 1000));
    current = (await hre.ethers.provider.getBlock("latest")).timestamp;
  }
  console.log(`  Voting window open. Chain ts: ${current}`);

  console.log("\n===========================================");
  console.log("Election ready.");
  console.log(`  Election ID:  ${electionId}`);
  console.log(`  Title:        2026 Board of Directors Election`);
  console.log(`  Candidates:   Sarah Chen, Marcus Webb`);
  console.log(`  Voting open:  now through ${new Date((chainNow + 30 * 24 * 60 * 60) * 1000).toISOString()}`);
  console.log("\n  Hardcode this in frontend/src/config.js:");
  console.log(`  ELECTION_ID: ${electionId}`);
  console.log("===========================================");
}

main().catch((err) => {
  console.error("\nSetup failed:", err.shortMessage || err.message);
  process.exitCode = 1;
});
