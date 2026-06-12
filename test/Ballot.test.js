const { expect } = require("chai");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { ethers } = require("hardhat");

const BOARD_ROLE   = ethers.id("BOARD_ROLE");
const RELAYER_ROLE = ethers.id("RELAYER_ROLE");

const BallotStatus = {
  Setup:      0n,
  Active:     1n,
  Closed:     2n,
  Tallied:    3n,
  Certified:  4n,
};

// Ballot types
const BOARD_ELECTION    = 0;
const BUDGET_APPROVAL   = 1;
const RULE_CHANGE       = 2;
const GENERAL           = 3;

// Simulate the receipt hash a backend would generate (keccak256 of a random secret)
const receiptA = ethers.id("secret-unit-A");
const receiptB = ethers.id("secret-unit-B");
const receiptC = ethers.id("secret-unit-C");

// Unit identity hashes (keccak256 of off-chain PII — used for one-vote-per-unit enforcement)
const unitA = ethers.id("unit-101");
const unitB = ethers.id("unit-102");
const unitC = ethers.id("unit-103");

async function deployFixture() {
  const [admin, boardMember, relayer, other] = await ethers.getSigners();
  const Ballot = await ethers.getContractFactory("Ballot");
  const ballot = await Ballot.deploy("Maplewood HOA", admin.address);
  await ballot.grantRole(BOARD_ROLE,   boardMember.address);
  await ballot.grantRole(RELAYER_ROLE, relayer.address);
  return { ballot, admin, boardMember, relayer, other };
}

async function createBasicBallot(ballot, boardMember, overrides = {}) {
  const now = await time.latest();
  const startTime = overrides.startTime ?? now + 60;
  const endTime   = overrides.endTime   ?? now + 3600;
  const tx = await ballot.connect(boardMember).createBallot(
    overrides.title          ?? "Annual Budget Ratification",
    overrides.description    ?? "Approve the 2026 operating budget",
    overrides.ballotType     ?? BUDGET_APPROVAL,
    overrides.choices        ?? ["Approve", "Reject"],
    BigInt(startTime),
    BigInt(endTime),
    overrides.registeredUnits ?? 100n,
    overrides.quorumPercent  ?? 30n,
    overrides.passThreshold  ?? 50n
  );
  return { tx, ballotId: 1, startTime, endTime };
}

describe("Ballot", function () {
  describe("constructor", function () {
    it("1. communityName set; ballotCount starts at 0", async function () {
      const { ballot } = await loadFixture(deployFixture);
      expect(await ballot.communityName()).to.equal("Maplewood HOA");
      expect(await ballot.ballotCount()).to.equal(0n);
    });
  });

  describe("createBallot", function () {
    it("2. board creates ballot; returns id 1; all fields stored", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      const startTime = now + 60;
      const endTime   = now + 3600;

      const id = await ballot.connect(boardMember).createBallot.staticCall(
        "Budget Vote", "Desc", GENERAL,
        ["Yes", "No"], BigInt(startTime), BigInt(endTime),
        200n, 40n, 50n
      );
      expect(id).to.equal(1n);

      await ballot.connect(boardMember).createBallot(
        "Budget Vote", "Desc", GENERAL,
        ["Yes", "No"], BigInt(startTime), BigInt(endTime),
        200n, 40n, 50n
      );

      const b = await ballot.getBallot(1);
      expect(b.id).to.equal(1n);
      expect(b.title).to.equal("Budget Vote");
      expect(b.registeredUnits).to.equal(200n);
      expect(b.quorumPercent).to.equal(40n);
      expect(b.passThreshold).to.equal(50n);
      expect(b.status).to.equal(BallotStatus.Setup);
      expect(b.resultsPublic).to.equal(false);
    });

    it("3. emits BallotCreated(id, title, ballotType, startTime, endTime)", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      const start = now + 60;
      const end   = now + 3600;
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", GENERAL, ["A", "B"],
          BigInt(start), BigInt(end), 50n, 0n, 50n
        )
      ).to.emit(ballot, "BallotCreated").withArgs(1n, "T", GENERAL, BigInt(start), BigInt(end));
    });

    it("4. non-board address cannot create — AccessControl revert", async function () {
      const { ballot, other } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(
        ballot.connect(other).createBallot(
          "T", "D", 0, ["A", "B"], BigInt(now + 60), BigInt(now + 3600), 10n, 0n, 50n
        )
      ).to.be.revertedWithCustomError(ballot, "AccessControlUnauthorizedAccount");
    });

    it("5. reverts 'At least 2 choices required' for 0 or 1 choices", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, [], BigInt(now + 60), BigInt(now + 3600), 10n, 0n, 50n
        )
      ).to.be.revertedWith("At least 2 choices required");
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, ["Only"], BigInt(now + 60), BigInt(now + 3600), 10n, 0n, 50n
        )
      ).to.be.revertedWith("At least 2 choices required");
    });

    it("6. reverts 'End must be after start' and 'Start must be in future'", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, ["A", "B"], BigInt(now + 3600), BigInt(now + 60), 10n, 0n, 50n
        )
      ).to.be.revertedWith("End must be after start");
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, ["A", "B"], BigInt(now - 1), BigInt(now + 3600), 10n, 0n, 50n
        )
      ).to.be.revertedWith("Start must be in future");
    });

    it("7. reverts on out-of-range quorumPercent or passThreshold (> 100)", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, ["A", "B"], BigInt(now + 60), BigInt(now + 3600), 10n, 101n, 50n
        )
      ).to.be.revertedWith("Quorum out of range");
      await expect(
        ballot.connect(boardMember).createBallot(
          "T", "D", 0, ["A", "B"], BigInt(now + 60), BigInt(now + 3600), 10n, 0n, 101n
        )
      ).to.be.revertedWith("Threshold out of range");
    });

    it("8. getChoices returns the choices array", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember, { choices: ["Yes", "No", "Abstain"] });
      const choices = await ballot.getChoices(1);
      expect(choices).to.deep.equal(["Yes", "No", "Abstain"]);
    });
  });

  describe("openBallot", function () {
    it("9. board opens ballot; status becomes Active", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      const b = await ballot.getBallot(1);
      expect(b.status).to.equal(BallotStatus.Active);
    });

    it("10. reverts 'Not in setup' when opening already-active ballot", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await expect(ballot.connect(boardMember).openBallot(1))
        .to.be.revertedWith("Not in setup");
    });

    it("11. reverts 'Ballot does not exist' for nonexistent id", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await expect(ballot.connect(boardMember).openBallot(999))
        .to.be.revertedWith("Ballot does not exist");
    });
  });

  describe("castVote", function () {
    it("12. relayer casts vote; hasVoted set; totalVotesCast increments; receipt stored", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      await ballot.connect(relayer).castVote(1, unitA, receiptA);

      const b = await ballot.getBallot(1);
      expect(b.totalVotesCast).to.equal(1n);
      expect(await ballot.hasVoted(1, unitA)).to.equal(true);

      const hashes = await ballot.getReceiptHashes(1);
      expect(hashes.length).to.equal(1);
      expect(hashes[0]).to.equal(receiptA);
    });

    it("13. emits VoteCast(ballotId, unitHash, receiptHash, timestamp)", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      await expect(ballot.connect(relayer).castVote(1, unitA, receiptA))
        .to.emit(ballot, "VoteCast")
        .withArgs(1n, unitA, receiptA, anyValue);
    });

    it("14. non-relayer address cannot cast — AccessControl revert", async function () {
      const { ballot, boardMember, other } = await loadFixture(deployFixture);
      const { startTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      await expect(ballot.connect(other).castVote(1, unitA, receiptA))
        .to.be.revertedWithCustomError(ballot, "AccessControlUnauthorizedAccount");
    });

    it("15. reverts 'Unit already voted' on duplicate unitHash for same ballot", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      await ballot.connect(relayer).castVote(1, unitA, receiptA);
      await expect(ballot.connect(relayer).castVote(1, unitA, receiptB))
        .to.be.revertedWith("Unit already voted");
    });

    it("16. reverts 'Ballot not active' when in Setup status", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await expect(ballot.connect(relayer).castVote(1, unitA, receiptA))
        .to.be.revertedWith("Ballot not active");
    });

    it("17. reverts 'Voting not started' when active but before startTime", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      // don't advance time — we're before startTime
      await expect(ballot.connect(relayer).castVote(1, unitA, receiptA))
        .to.be.revertedWith("Voting not started");
    });

    it("18. reverts 'Voting ended' after endTime", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { endTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(endTime + 1);
      await expect(ballot.connect(relayer).castVote(1, unitA, receiptA))
        .to.be.revertedWith("Voting ended");
    });

    it("19. three units can each vote; receipts accumulate independently", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      await ballot.connect(relayer).castVote(1, unitA, receiptA);
      await ballot.connect(relayer).castVote(1, unitB, receiptB);
      await ballot.connect(relayer).castVote(1, unitC, receiptC);

      const b = await ballot.getBallot(1);
      expect(b.totalVotesCast).to.equal(3n);

      expect(await ballot.verifyReceipt(1, receiptA)).to.equal(true);
      expect(await ballot.verifyReceipt(1, receiptB)).to.equal(true);
      expect(await ballot.verifyReceipt(1, receiptC)).to.equal(true);
      expect(await ballot.verifyReceipt(1, ethers.id("unknown"))).to.equal(false);
    });
  });

  describe("closeBallot", function () {
    it("20. board closes ballot after endTime; emits BallotClosed", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime, endTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);
      await ballot.connect(relayer).castVote(1, unitA, receiptA);
      await time.increaseTo(endTime + 1);

      await expect(ballot.connect(boardMember).closeBallot(1))
        .to.emit(ballot, "BallotClosed")
        .withArgs(1n, 1n, anyValue);

      expect((await ballot.getBallot(1)).status).to.equal(BallotStatus.Closed);
    });

    it("21. reverts 'Voting period not ended' when called before endTime", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await expect(ballot.connect(boardMember).closeBallot(1))
        .to.be.revertedWith("Voting period not ended");
    });
  });

  describe("recordTally", function () {
    async function setupForTally(ballot, boardMember, relayer, voteCount = 3) {
      const { startTime, endTime } = await createBasicBallot(ballot, boardMember, {
        registeredUnits: 10n,
      });
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      const units    = [unitA, unitB, unitC].slice(0, voteCount);
      const receipts = [receiptA, receiptB, receiptC].slice(0, voteCount);
      for (let i = 0; i < voteCount; i++) {
        await ballot.connect(relayer).castVote(1, units[i], receipts[i]);
      }
      await time.increaseTo(endTime + 1);
      await ballot.connect(boardMember).closeBallot(1);
      return { startTime, endTime };
    }

    it("22. board records tally; status becomes Tallied; counts stored; getTally reverts until certified", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForTally(ballot, boardMember, relayer, 3);

      const tallyHash = ethers.id("tally-commitment");
      await ballot.connect(boardMember).recordTally(1, [2n, 1n], tallyHash);

      const b = await ballot.getBallot(1);
      expect(b.status).to.equal(BallotStatus.Tallied);
      expect(b.tallyHash).to.equal(tallyHash);

      // resultsPublic is still false until certifyBallot — getTally must revert
      await expect(ballot.getTally(1)).to.be.revertedWith("Results not yet public");
    });

    it("23. emits TallyRecorded(ballotId, choiceCounts, tallyHash)", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForTally(ballot, boardMember, relayer, 2);
      const hash = ethers.id("tally");
      await expect(ballot.connect(boardMember).recordTally(1, [1n, 1n], hash))
        .to.emit(ballot, "TallyRecorded")
        .withArgs(1n, [1n, 1n], hash);
    });

    it("24. reverts 'Tally does not match cast count' when sum is wrong", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForTally(ballot, boardMember, relayer, 2);
      await expect(
        ballot.connect(boardMember).recordTally(1, [2n, 2n], ethers.id("h"))
      ).to.be.revertedWith("Tally does not match cast count");
    });

    it("25. reverts 'Choice count mismatch' when array length differs from choices length", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForTally(ballot, boardMember, relayer, 2);
      await expect(
        ballot.connect(boardMember).recordTally(1, [1n, 0n, 1n], ethers.id("h"))
      ).to.be.revertedWith("Choice count mismatch");
    });

    it("26. reverts 'Ballot not closed' when not in Closed status", async function () {
      const { ballot, boardMember } = await loadFixture(deployFixture);
      await createBasicBallot(ballot, boardMember);
      await expect(
        ballot.connect(boardMember).recordTally(1, [0n, 0n], ethers.id("h"))
      ).to.be.revertedWith("Ballot not closed");
    });
  });

  describe("certifyBallot + pass/fail logic", function () {
    async function setupForCertify(ballot, boardMember, relayer, opts = {}) {
      const { startTime, endTime } = await createBasicBallot(ballot, boardMember, {
        registeredUnits: opts.registeredUnits ?? 10n,
        quorumPercent:   opts.quorumPercent   ?? 30n,
        passThreshold:   opts.passThreshold   ?? 50n,
        choices:         opts.choices         ?? ["Approve", "Reject"],
      });
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);

      const voteCount = opts.voteCount ?? 3;
      const units    = [unitA, unitB, unitC].slice(0, voteCount);
      const receipts = [receiptA, receiptB, receiptC].slice(0, voteCount);
      for (let i = 0; i < voteCount; i++) {
        await ballot.connect(relayer).castVote(1, units[i], receipts[i]);
      }
      await time.increaseTo(endTime + 1);
      await ballot.connect(boardMember).closeBallot(1);
      await ballot.connect(boardMember).recordTally(1, opts.counts ?? [2n, 1n], ethers.id("h"));
    }

    it("27. certified ballot: status=Certified, resultsPublic=true; emits BallotCertified", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForCertify(ballot, boardMember, relayer);

      await expect(ballot.connect(boardMember).certifyBallot(1))
        .to.emit(ballot, "BallotCertified")
        .withArgs(1n, anyValue, anyValue);

      const b = await ballot.getBallot(1);
      expect(b.status).to.equal(BallotStatus.Certified);
      expect(b.resultsPublic).to.equal(true);
    });

    it("28. passed=true when quorum met and leading choice >= passThreshold", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      // 3/10 = 30% quorum; quorumPercent=30 → exactly met. Leading choice 2/3 = 66% ≥ 50%
      await setupForCertify(ballot, boardMember, relayer, { counts: [2n, 1n] });
      await ballot.connect(boardMember).certifyBallot(1);
      expect((await ballot.getBallot(1)).passed).to.equal(true);
    });

    it("29. passed=false when quorum not met", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      // 1/10 = 10% quorum; quorumPercent=30 → not met → passed=false
      await setupForCertify(ballot, boardMember, relayer, { voteCount: 1, counts: [1n, 0n] });
      await ballot.connect(boardMember).certifyBallot(1);
      expect((await ballot.getBallot(1)).passed).to.equal(false);
    });

    it("30. passed=false when leading choice below passThreshold despite quorum", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      // 3/10 = 30% quorum met; but with 3 choices, leading choice = 1/3 = 33% < 50% threshold
      await setupForCertify(ballot, boardMember, relayer, {
        choices: ["Option A", "Option B", "Option C"],
        counts: [1n, 1n, 1n], // each gets 33% — none clears the 50% pass threshold
      });
      await ballot.connect(boardMember).certifyBallot(1);
      expect((await ballot.getBallot(1)).passed).to.equal(false);
    });

    it("31. passed=true when quorumPercent=0 (no quorum required)", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForCertify(ballot, boardMember, relayer, {
        quorumPercent: 0n, voteCount: 1, counts: [1n, 0n],
      });
      await ballot.connect(boardMember).certifyBallot(1);
      expect((await ballot.getBallot(1)).passed).to.equal(true);
    });

    it("32. getTally reverts before certification; returns counts after", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      await setupForCertify(ballot, boardMember, relayer);
      await expect(ballot.getTally(1)).to.be.revertedWith("Results not yet public");

      await ballot.connect(boardMember).certifyBallot(1);
      const tally = await ballot.getTally(1);
      expect(tally[0]).to.equal(2n);
      expect(tally[1]).to.equal(1n);
    });

    it("33. reverts 'Tally not recorded' when certifying from Closed (not Tallied)", async function () {
      const { ballot, boardMember, relayer } = await loadFixture(deployFixture);
      const { startTime, endTime } = await createBasicBallot(ballot, boardMember);
      await ballot.connect(boardMember).openBallot(1);
      await time.increaseTo(startTime + 1);
      await time.increaseTo(endTime + 1);
      await ballot.connect(boardMember).closeBallot(1);

      await expect(ballot.connect(boardMember).certifyBallot(1))
        .to.be.revertedWith("Tally not recorded");
    });
  });
});
