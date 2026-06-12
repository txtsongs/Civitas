/**
 * Civitas — Contract Deployment Script
 *
 * Deploys the per-community contract suite and registers it in CommunityFactory.
 * Each community gets its own isolated: UnitRoster, BoardMotions, Ledger, Ballot.
 *
 * Usage:
 *   npx hardhat run scripts/deploy.js --network hardhat      # local dev
 *   npx hardhat run scripts/deploy.js --network apothem      # staging
 *   npx hardhat run scripts/deploy.js --network base         # production
 *
 * Required environment variables (see .env.example):
 *   DEPLOYER_PRIVATE_KEY   — deployer / platform admin
 *   RELAYER_ADDRESS        — backend relayer wallet address (granted RELAYER_ROLE)
 *   BOARD_ADDRESSES        — comma-separated board member addresses (granted BOARD_ROLE)
 *   COMMUNITY_NAME         — human-readable name for the first community
 *   FACTORY_ADDRESS        — (optional) existing CommunityFactory to reuse
 */

const fs   = require("fs");
const path = require("path");
const hre  = require("hardhat");

const CONTRACTS_IN_ORDER = [
  "CommunityFactory",
  "UnitRoster",
  "BoardMotions",
  "Ledger",
  "Ballot",
];

async function main() {
  const network  = await hre.ethers.provider.getNetwork();
  const signers  = await hre.ethers.getSigners();
  if (!signers.length) throw new Error("No signer. Set DEPLOYER_PRIVATE_KEY in .env.");

  const deployer = signers[0];
  const balance  = await hre.ethers.provider.getBalance(deployer.address);
  const symbol   = network.chainId === 51n ? "TXDC" : "ETH";

  const relayerAddress  = process.env.RELAYER_ADDRESS || deployer.address;
  const boardAddresses  = (process.env.BOARD_ADDRESSES || deployer.address)
    .split(",").map(a => a.trim()).filter(Boolean);
  const communityName   = process.env.COMMUNITY_NAME || "Civitas Demo HOA";

  log("===========================================");
  log("Civitas — Smart Contract Deployment");
  log("===========================================");
  log(`Network:     ${hre.network.name} (chain ${network.chainId})`);
  log(`Deployer:    ${deployer.address}`);
  log(`Balance:     ${hre.ethers.formatEther(balance)} ${symbol}`);
  log(`Community:   ${communityName}`);
  log(`Relayer:     ${relayerAddress}`);
  log(`Board (${boardAddresses.length}): ${boardAddresses.join(", ")}`);
  log("===========================================\n");

  if (balance === 0n) {
    throw new Error(`Deployer has 0 ${symbol}. Fund it before deploying.`);
  }

  const deployed = {};

  // ------------------------------------------------------------------
  // 1. Deploy or reuse CommunityFactory
  // ------------------------------------------------------------------
  let factory;
  if (process.env.FACTORY_ADDRESS) {
    log(`Reusing CommunityFactory at ${process.env.FACTORY_ADDRESS}`);
    factory = await hre.ethers.getContractAt("CommunityFactory", process.env.FACTORY_ADDRESS);
    deployed.CommunityFactory = process.env.FACTORY_ADDRESS;
  } else {
    factory = await deployContract("CommunityFactory", [deployer.address]);
    deployed.CommunityFactory = await factory.getAddress();
  }

  // ------------------------------------------------------------------
  // 2. Deploy per-community suite
  // ------------------------------------------------------------------
  const BOARD_ROLE   = hre.ethers.id("BOARD_ROLE");
  const RELAYER_ROLE = hre.ethers.id("RELAYER_ROLE");

  const roster  = await deployContract("UnitRoster",   [communityName, deployer.address]);
  const motions = await deployContract("BoardMotions", [communityName, deployer.address]);
  const ledger  = await deployContract("Ledger",       [communityName, deployer.address]);
  const ballot  = await deployContract("Ballot",       [communityName, deployer.address]);

  // ------------------------------------------------------------------
  // 3. Wire roles
  // ------------------------------------------------------------------
  log("Granting roles…");
  for (const contract of [roster, motions, ledger, ballot]) {
    await (await contract.grantRole(RELAYER_ROLE, relayerAddress)).wait();
    for (const addr of boardAddresses) {
      await (await contract.grantRole(BOARD_ROLE, addr)).wait();
    }
  }
  log("  Roles granted.\n");

  // ------------------------------------------------------------------
  // 4. Register community in factory
  // ------------------------------------------------------------------
  log("Registering community in factory…");
  const rosterAddr  = await roster.getAddress();
  const motionsAddr = await motions.getAddress();
  const ledgerAddr  = await ledger.getAddress();
  const ballotAddr  = await ballot.getAddress();

  const tx = await factory.registerCommunity(
    communityName, rosterAddr, motionsAddr, ledgerAddr, ballotAddr
  );
  const receipt = await tx.wait();
  const communityId = await factory.communityCount();
  log(`  Community registered with id ${communityId}.\n`);

  deployed.UnitRoster   = rosterAddr;
  deployed.BoardMotions = motionsAddr;
  deployed.Ledger       = ledgerAddr;
  deployed.Ballot       = ballotAddr;

  // ------------------------------------------------------------------
  // 5. Persist address book
  // ------------------------------------------------------------------
  const outDir  = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const outPath = path.join(outDir, `${hre.network.name}.json`);
  let existing  = {};
  if (fs.existsSync(outPath)) {
    try { existing = JSON.parse(fs.readFileSync(outPath, "utf8")); } catch {}
  }

  const payload = {
    network:     hre.network.name,
    chainId:     Number(network.chainId),
    deployer:    deployer.address,
    deployedAt:  new Date().toISOString(),
    communities: [
      ...(existing.communities || []),
      {
        communityId: Number(communityId),
        name:        communityName,
        contracts: {
          CommunityFactory: deployed.CommunityFactory,
          UnitRoster:       rosterAddr,
          BoardMotions:     motionsAddr,
          Ledger:           ledgerAddr,
          Ballot:           ballotAddr,
        },
      },
    ],
  };

  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");

  log("===========================================");
  log("Deployment complete.");
  log(`Address book saved to ${outPath}`);
  log("===========================================");
}

async function deployContract(name, args = []) {
  process.stdout.write(`Deploying ${name}…`);
  const Factory  = await hre.ethers.getContractFactory(name);
  const contract = await Factory.deploy(...args);
  await contract.waitForDeployment();
  const addr = await contract.getAddress();
  console.log(`  ${addr}`);
  return contract;
}

function log(...args) { console.log(...args); }

main().catch(err => {
  console.error("\nDeployment aborted.\n", err);
  process.exitCode = 1;
});
