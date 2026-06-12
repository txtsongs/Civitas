const { expect } = require("chai");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { ethers } = require("hardhat");

const BOARD_ROLE   = ethers.id("BOARD_ROLE");
const RELAYER_ROLE = ethers.id("RELAYER_ROLE");
const ADMIN_ROLE   = ethers.ZeroHash;

const unit1Hash = ethers.id("unit-1-owner-pii");
const unit2Hash = ethers.id("unit-2-owner-pii");
const unit3Hash = ethers.id("unit-3-owner-pii");

async function deployFixture() {
  const signers = await ethers.getSigners();
  const [admin, boardMember, relayer, other] = signers;

  const UnitRoster = await ethers.getContractFactory("UnitRoster");
  const roster = await UnitRoster.deploy("Maplewood HOA", admin.address);

  await roster.grantRole(BOARD_ROLE, boardMember.address);
  await roster.grantRole(RELAYER_ROLE, relayer.address);

  return { roster, admin, boardMember, relayer, other };
}

describe("UnitRoster", function () {
  describe("constructor", function () {
    it("1. sets communityName and grants DEFAULT_ADMIN_ROLE to admin", async function () {
      const { roster, admin } = await loadFixture(deployFixture);
      expect(await roster.communityName()).to.equal("Maplewood HOA");
      expect(await roster.hasRole(ADMIN_ROLE, admin.address)).to.equal(true);
    });

    it("2. totalUnits and activeUnits start at 0", async function () {
      const { roster } = await loadFixture(deployFixture);
      expect(await roster.totalUnits()).to.equal(0n);
      expect(await roster.activeUnits()).to.equal(0n);
    });
  });

  describe("enrollUnit", function () {
    it("3. board can enroll a unit; counters increment; isEnrolled returns true", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(101, unit1Hash);

      expect(await roster.totalUnits()).to.equal(1n);
      expect(await roster.activeUnits()).to.equal(1n);
      expect(await roster.isEnrolled(unit1Hash)).to.equal(true);

      const u = await roster.getUnit(unit1Hash);
      expect(u.unitNumber).to.equal(101n);
      expect(u.identityHash).to.equal(unit1Hash);
      expect(u.active).to.equal(true);
    });

    it("4. emits UnitEnrolled(identityHash, unitNumber, timestamp)", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await expect(roster.connect(boardMember).enrollUnit(101, unit1Hash))
        .to.emit(roster, "UnitEnrolled")
        .withArgs(unit1Hash, 101n, anyValue);
    });

    it("5. non-board address cannot enroll — AccessControl revert", async function () {
      const { roster, other } = await loadFixture(deployFixture);
      await expect(roster.connect(other).enrollUnit(101, unit1Hash))
        .to.be.revertedWithCustomError(roster, "AccessControlUnauthorizedAccount");
    });

    it("6. reverts 'Unit already enrolled' for duplicate identityHash", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(101, unit1Hash);
      await expect(roster.connect(boardMember).enrollUnit(102, unit1Hash))
        .to.be.revertedWith("Unit already enrolled");
    });

    it("7. reverts 'Unit number already taken' for duplicate unitNumber", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(101, unit1Hash);
      await expect(roster.connect(boardMember).enrollUnit(101, unit2Hash))
        .to.be.revertedWith("Unit number already taken");
    });

    it("8. reverts 'Invalid identity hash' for zero bytes32", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await expect(roster.connect(boardMember).enrollUnit(101, ethers.ZeroHash))
        .to.be.revertedWith("Invalid identity hash");
    });

    it("9. three units enrolled sequentially have independent state", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(1, unit1Hash);
      await roster.connect(boardMember).enrollUnit(2, unit2Hash);
      await roster.connect(boardMember).enrollUnit(3, unit3Hash);

      expect(await roster.totalUnits()).to.equal(3n);
      expect(await roster.activeUnits()).to.equal(3n);

      const u1 = await roster.getUnit(unit1Hash);
      const u2 = await roster.getUnit(unit2Hash);
      expect(u1.unitNumber).to.equal(1n);
      expect(u2.unitNumber).to.equal(2n);
      expect(await roster.unitToHash(1)).to.equal(unit1Hash);
      expect(await roster.unitToHash(2)).to.equal(unit2Hash);
    });
  });

  describe("revokeUnit", function () {
    it("10. board can revoke; activeUnits decrements; isEnrolled returns false", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(101, unit1Hash);
      await roster.connect(boardMember).revokeUnit(unit1Hash);

      expect(await roster.activeUnits()).to.equal(0n);
      expect(await roster.totalUnits()).to.equal(1n); // totalUnits never decrements
      expect(await roster.isEnrolled(unit1Hash)).to.equal(false);
    });

    it("11. emits UnitRevoked with correct unitNumber", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(202, unit1Hash);
      await expect(roster.connect(boardMember).revokeUnit(unit1Hash))
        .to.emit(roster, "UnitRevoked")
        .withArgs(unit1Hash, 202n, anyValue);
    });

    it("12. reverts 'Unit not active' for unenrolled or already-revoked hash", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await expect(roster.connect(boardMember).revokeUnit(unit1Hash))
        .to.be.revertedWith("Unit not active");

      await roster.connect(boardMember).enrollUnit(101, unit1Hash);
      await roster.connect(boardMember).revokeUnit(unit1Hash);
      await expect(roster.connect(boardMember).revokeUnit(unit1Hash))
        .to.be.revertedWith("Unit not active");
    });

    it("13. revoking clears unitToHash so the unit number can be reused", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await roster.connect(boardMember).enrollUnit(101, unit1Hash);
      await roster.connect(boardMember).revokeUnit(unit1Hash);
      // unit number 101 is now free
      await expect(roster.connect(boardMember).enrollUnit(101, unit2Hash))
        .to.not.be.reverted;
    });
  });

  describe("getUnit", function () {
    it("14. reverts 'Unit not found' for inactive or unenrolled hash", async function () {
      const { roster, boardMember } = await loadFixture(deployFixture);
      await expect(roster.getUnit(unit1Hash)).to.be.revertedWith("Unit not found");

      await roster.connect(boardMember).enrollUnit(1, unit1Hash);
      await roster.connect(boardMember).revokeUnit(unit1Hash);
      await expect(roster.getUnit(unit1Hash)).to.be.revertedWith("Unit not found");
    });
  });
});

// chai's anyValue helper for event args we don't want to match exactly
const anyValue = require("@nomicfoundation/hardhat-chai-matchers/withArgs").anyValue;
