const { expect } = require("chai");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { ethers } = require("hardhat");

const BOARD_ROLE = ethers.id("BOARD_ROLE");

const EntryType = { Budget: 0n, Expenditure: 1n };

async function deployFixture() {
  const [admin, boardMember, other] = await ethers.getSigners();
  const Ledger = await ethers.getContractFactory("Ledger");
  const ledger = await Ledger.deploy("Maplewood HOA", admin.address);
  await ledger.grantRole(BOARD_ROLE, boardMember.address);
  return { ledger, admin, boardMember, other };
}

async function recordExpenditure(ledger, signer, overrides = {}) {
  return ledger.connect(signer).recordEntry(
    overrides.entryType    ?? 1n, // Expenditure
    overrides.category     ?? "Landscaping",
    overrides.description  ?? "Monthly lawn service",
    overrides.amountCents  ?? 45000n, // $450.00
    overrides.vendor       ?? "GreenThumb Landscaping",
    overrides.documentHash ?? "sha256:abc123",
    overrides.periodStart  ?? 0n,
    overrides.periodEnd    ?? 0n
  );
}

describe("Ledger", function () {
  describe("constructor", function () {
    it("1. communityName set; counters start at 0", async function () {
      const { ledger } = await loadFixture(deployFixture);
      expect(await ledger.communityName()).to.equal("Maplewood HOA");
      expect(await ledger.entryCount()).to.equal(0n);
      expect(await ledger.totalBudgetedCents()).to.equal(0n);
      expect(await ledger.totalSpentCents()).to.equal(0n);
    });
  });

  describe("recordEntry — Expenditure", function () {
    it("2. board records expenditure; entryCount increments; all fields stored", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      const id = await ledger
        .connect(boardMember)
        .recordEntry.staticCall(
          1n, "Landscaping", "Lawn service", 45000n,
          "GreenThumb", "sha256:doc", 0n, 0n
        );
      expect(id).to.equal(1n);

      await recordExpenditure(ledger, boardMember);
      expect(await ledger.entryCount()).to.equal(1n);
      expect(await ledger.totalSpentCents()).to.equal(45000n);
      expect(await ledger.totalBudgetedCents()).to.equal(0n);

      const e = await ledger.getEntry(1);
      expect(e.id).to.equal(1n);
      expect(e.entryType).to.equal(1n);
      expect(e.category).to.equal("Landscaping");
      expect(e.description).to.equal("Monthly lawn service");
      expect(e.amountCents).to.equal(45000n);
      expect(e.vendor).to.equal("GreenThumb Landscaping");
      expect(e.documentHash).to.equal("sha256:abc123");
    });

    it("3. emits EntryRecorded(id, entryType, category, amountCents, vendor, timestamp)", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await expect(recordExpenditure(ledger, boardMember))
        .to.emit(ledger, "EntryRecorded")
        .withArgs(1n, 1n, "Landscaping", 45000n, "GreenThumb Landscaping", anyValue);
    });

    it("4. non-board address cannot record — AccessControl revert", async function () {
      const { ledger, other } = await loadFixture(deployFixture);
      await expect(recordExpenditure(ledger, other))
        .to.be.revertedWithCustomError(ledger, "AccessControlUnauthorizedAccount");
    });

    it("5. reverts 'Amount must be positive' for zero amountCents", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await expect(
        ledger.connect(boardMember).recordEntry(1n, "Cat", "Desc", 0n, "V", "H", 0n, 0n)
      ).to.be.revertedWith("Amount must be positive");
    });

    it("6. reverts 'Category required' for empty category", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await expect(
        ledger.connect(boardMember).recordEntry(1n, "", "Desc", 100n, "V", "H", 0n, 0n)
      ).to.be.revertedWith("Category required");
    });

    it("7. reverts 'Description required' for empty description", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await expect(
        ledger.connect(boardMember).recordEntry(1n, "Cat", "", 100n, "V", "H", 0n, 0n)
      ).to.be.revertedWith("Description required");
    });
  });

  describe("recordEntry — Budget", function () {
    it("8. budget entry increments totalBudgetedCents, not totalSpentCents", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await ledger.connect(boardMember).recordEntry(
        0n, "Insurance", "Annual premium", 240000n, "ABC Insurance", "", 0n, 0n
      );
      expect(await ledger.totalBudgetedCents()).to.equal(240000n);
      expect(await ledger.totalSpentCents()).to.equal(0n);
    });

    it("9. budget and expenditure entries accumulate independently", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await ledger.connect(boardMember).recordEntry(0n, "C", "D", 100000n, "V", "", 0n, 0n);
      await ledger.connect(boardMember).recordEntry(1n, "C", "D", 45000n, "V", "", 0n, 0n);
      await ledger.connect(boardMember).recordEntry(1n, "C", "D", 32000n, "V", "", 0n, 0n);

      expect(await ledger.entryCount()).to.equal(3n);
      expect(await ledger.totalBudgetedCents()).to.equal(100000n);
      expect(await ledger.totalSpentCents()).to.equal(77000n);
    });
  });

  describe("getEntry", function () {
    it("10. reverts 'Entry does not exist' for id 0 or unused id", async function () {
      const { ledger } = await loadFixture(deployFixture);
      await expect(ledger.getEntry(0)).to.be.revertedWith("Entry does not exist");
      await expect(ledger.getEntry(999)).to.be.revertedWith("Entry does not exist");
    });

    it("11. recordedBy matches board member address", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await recordExpenditure(ledger, boardMember);
      const e = await ledger.getEntry(1);
      expect(e.recordedBy).to.equal(boardMember.address);
    });

    it("12. periodStart and periodEnd stored correctly", async function () {
      const { ledger, boardMember } = await loadFixture(deployFixture);
      await ledger.connect(boardMember).recordEntry(
        1n, "Cat", "Desc", 1000n, "V", "", 1700000000n, 1702592000n
      );
      const e = await ledger.getEntry(1);
      expect(e.periodStart).to.equal(1700000000n);
      expect(e.periodEnd).to.equal(1702592000n);
    });
  });
});
