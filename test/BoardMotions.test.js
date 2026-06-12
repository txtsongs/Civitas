const { expect } = require("chai");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { ethers } = require("hardhat");

const BOARD_ROLE = ethers.id("BOARD_ROLE");

const MotionStatus = {
  Proposed:   0n,
  Adopted:    1n,
  InProgress: 2n,
  Fulfilled:  3n,
  Failed:     4n,
};

async function deployFixture() {
  const [admin, boardMember, other] = await ethers.getSigners();
  const BoardMotions = await ethers.getContractFactory("BoardMotions");
  const motions = await BoardMotions.deploy("Maplewood HOA", admin.address);
  await motions.grantRole(BOARD_ROLE, boardMember.address);
  return { motions, admin, boardMember, other };
}

async function recordBasicMotion(motions, signer, overrides = {}) {
  const now = await time.latest();
  return motions.connect(signer).recordMotion(
    overrides.title       ?? "Repave the parking lot",
    overrides.motionText  ?? "The board commits to repaving the visitor lot by Oct 1 2026.",
    overrides.category    ?? "Infrastructure",
    overrides.mover       ?? "Jane Smith",
    overrides.deadline    ?? BigInt(now + 86400 * 90),
    overrides.evidenceHash ?? ""
  );
}

describe("BoardMotions", function () {
  describe("constructor", function () {
    it("1. sets communityName; motionCount starts at 0", async function () {
      const { motions } = await loadFixture(deployFixture);
      expect(await motions.communityName()).to.equal("Maplewood HOA");
      expect(await motions.motionCount()).to.equal(0n);
    });
  });

  describe("recordMotion", function () {
    it("2. board records motion; motionCount increments; all fields stored", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      const deadline = BigInt(now + 86400 * 90);

      const id = await motions
        .connect(boardMember)
        .recordMotion.staticCall(
          "Repave parking lot",
          "Board commits to repaving by Oct 1.",
          "Infrastructure",
          "Jane Smith",
          deadline,
          "sha256abc"
        );
      expect(id).to.equal(1n);

      await motions
        .connect(boardMember)
        .recordMotion(
          "Repave parking lot",
          "Board commits to repaving by Oct 1.",
          "Infrastructure",
          "Jane Smith",
          deadline,
          "sha256abc"
        );

      expect(await motions.motionCount()).to.equal(1n);
      const m = await motions.getMotion(1);
      expect(m.id).to.equal(1n);
      expect(m.title).to.equal("Repave parking lot");
      expect(m.motionText).to.equal("Board commits to repaving by Oct 1.");
      expect(m.category).to.equal("Infrastructure");
      expect(m.mover).to.equal("Jane Smith");
      expect(m.deadline).to.equal(deadline);
      expect(m.evidenceHash).to.equal("sha256abc");
      expect(m.status).to.equal(MotionStatus.Proposed);
    });

    it("3. emits MotionRecorded with correct fields", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      const now = await time.latest();
      const deadline = BigInt(now + 86400);
      await expect(
        motions.connect(boardMember).recordMotion("T", "Text", "Cat", "Mover", deadline, "")
      )
        .to.emit(motions, "MotionRecorded")
        .withArgs(1n, "T", "Cat", deadline, anyValue);
    });

    it("4. non-board address cannot record — AccessControl revert", async function () {
      const { motions, other } = await loadFixture(deployFixture);
      await expect(
        motions.connect(other).recordMotion("T", "Text", "C", "M", 0n, "")
      ).to.be.revertedWithCustomError(motions, "AccessControlUnauthorizedAccount");
    });

    it("5. reverts 'Title required' for empty title", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await expect(
        motions.connect(boardMember).recordMotion("", "Text", "C", "M", 0n, "")
      ).to.be.revertedWith("Title required");
    });

    it("6. reverts 'Motion text required' for empty motionText", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await expect(
        motions.connect(boardMember).recordMotion("T", "", "C", "M", 0n, "")
      ).to.be.revertedWith("Motion text required");
    });

    it("7. three motions get sequential ids with independent state", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember, { title: "M1" });
      await recordBasicMotion(motions, boardMember, { title: "M2" });
      await recordBasicMotion(motions, boardMember, { title: "M3" });

      expect(await motions.motionCount()).to.equal(3n);
      expect((await motions.getMotion(1)).title).to.equal("M1");
      expect((await motions.getMotion(2)).title).to.equal("M2");
      expect((await motions.getMotion(3)).title).to.equal("M3");
    });
  });

  describe("updateStatus", function () {
    it("8. board can advance Proposed → Adopted → InProgress → Fulfilled", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember);

      await motions.connect(boardMember).updateStatus(1, MotionStatus.Adopted, "");
      expect((await motions.getMotion(1)).status).to.equal(MotionStatus.Adopted);

      await motions.connect(boardMember).updateStatus(1, MotionStatus.InProgress, "ipfs://progress");
      expect((await motions.getMotion(1)).status).to.equal(MotionStatus.InProgress);
      expect((await motions.getMotion(1)).evidenceHash).to.equal("ipfs://progress");

      await motions.connect(boardMember).updateStatus(1, MotionStatus.Fulfilled, "ipfs://done");
      expect((await motions.getMotion(1)).status).to.equal(MotionStatus.Fulfilled);
    });

    it("9. emits MotionStatusUpdated with oldStatus, newStatus, evidenceHash", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember);
      await expect(
        motions.connect(boardMember).updateStatus(1, MotionStatus.Adopted, "hash123")
      )
        .to.emit(motions, "MotionStatusUpdated")
        .withArgs(1n, MotionStatus.Proposed, MotionStatus.Adopted, "hash123", anyValue);
    });

    it("10. reverts 'Terminal status cannot change' from Fulfilled or Failed", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember);
      await motions.connect(boardMember).updateStatus(1, MotionStatus.Fulfilled, "");
      await expect(
        motions.connect(boardMember).updateStatus(1, MotionStatus.InProgress, "")
      ).to.be.revertedWith("Terminal status cannot change");

      await recordBasicMotion(motions, boardMember);
      await motions.connect(boardMember).updateStatus(2, MotionStatus.Failed, "");
      await expect(
        motions.connect(boardMember).updateStatus(2, MotionStatus.Adopted, "")
      ).to.be.revertedWith("Terminal status cannot change");
    });

    it("11. reverts 'Status unchanged' when new status equals current status", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember);
      await expect(
        motions.connect(boardMember).updateStatus(1, MotionStatus.Proposed, "")
      ).to.be.revertedWith("Status unchanged");
    });

    it("12. reverts 'Motion does not exist' for nonexistent id", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await expect(
        motions.connect(boardMember).updateStatus(999, MotionStatus.Adopted, "")
      ).to.be.revertedWith("Motion does not exist");
    });

    it("13. non-board address cannot update status", async function () {
      const { motions, boardMember, other } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember);
      await expect(
        motions.connect(other).updateStatus(1, MotionStatus.Adopted, "")
      ).to.be.revertedWithCustomError(motions, "AccessControlUnauthorizedAccount");
    });

    it("14. evidenceHash update is skipped when empty string passed", async function () {
      const { motions, boardMember } = await loadFixture(deployFixture);
      await recordBasicMotion(motions, boardMember, { evidenceHash: "original" });
      await motions.connect(boardMember).updateStatus(1, MotionStatus.Adopted, "");
      expect((await motions.getMotion(1)).evidenceHash).to.equal("original");
    });
  });

  describe("getMotion", function () {
    it("15. reverts 'Motion does not exist' for id 0 or unused id", async function () {
      const { motions } = await loadFixture(deployFixture);
      await expect(motions.getMotion(0)).to.be.revertedWith("Motion does not exist");
      await expect(motions.getMotion(999)).to.be.revertedWith("Motion does not exist");
    });
  });
});
