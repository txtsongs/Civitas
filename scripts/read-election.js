const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const addressBook = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "..", "deployments", `${hre.network.name}.json`),
      "utf8"
    )
  );

  const civicVote = await hre.ethers.getContractAt(
    "CivicVote",
    addressBook.contracts.CivicVote
  );

  const count = await civicVote.electionCount();
  const chainNow = (await hre.ethers.provider.getBlock("latest")).timestamp;
  const statusNames = ["Setup", "Active", "Closed", "Tallied", "Certified"];

  console.log(`Chain timestamp: ${chainNow} (${new Date(Number(chainNow) * 1000).toISOString()})`);
  console.log(`Total elections: ${count}\n`);

  for (let i = 1n; i <= count; i++) {
    const e = await civicVote.getElection(i);
    console.log(`--- Election ${i} ---`);
    console.log(`  Title:       ${e.title}`);
    console.log(`  Jurisdiction: ${e.jurisdiction}`);
    console.log(`  Type:        ${e.electionType}`);
    console.log(`  Status:      ${statusNames[Number(e.status)]}`);
    console.log(`  startTime:   ${e.startTime} (${new Date(Number(e.startTime) * 1000).toISOString()})`);
    console.log(`  endTime:     ${e.endTime} (${new Date(Number(e.endTime) * 1000).toISOString()})`);
    console.log(`  Voting open: ${chainNow >= e.startTime && chainNow <= e.endTime}`);
    console.log(`  Votes cast:  ${e.totalVotesCast}`);
    console.log(`  Reg. voters: ${e.registeredVoters}`);

    // Read candidates
    let ci = 0;
    while (true) {
      try {
        const cand = await civicVote.electionCandidates(i, ci);
        console.log(`  Candidate ${ci}: ${cand.name} (${cand.party}) — ${cand.voteCount} votes`);
        console.log(`    Platform: ${cand.platform}`);
        ci++;
      } catch {
        break;
      }
    }
    console.log();
  }
}

main().catch((err) => {
  console.error(err.shortMessage || err.message);
  process.exitCode = 1;
});
