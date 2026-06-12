const { expect } = require("chai");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { ethers } = require("hardhat");

async function deployFixture() {
  const [owner, other] = await ethers.getSigners();
  const CommunityFactory = await ethers.getContractFactory("CommunityFactory");
  const factory = await CommunityFactory.deploy(owner.address);

  // Pre-deploy a community suite for registration tests
  const UnitRoster   = await ethers.getContractFactory("UnitRoster");
  const BoardMotions = await ethers.getContractFactory("BoardMotions");
  const Ledger       = await ethers.getContractFactory("Ledger");
  const Ballot       = await ethers.getContractFactory("Ballot");

  const roster  = await UnitRoster.deploy("Oak Creek",   owner.address);
  const motions = await BoardMotions.deploy("Oak Creek", owner.address);
  const ledger  = await Ledger.deploy("Oak Creek",       owner.address);
  const ballot  = await Ballot.deploy("Oak Creek",       owner.address);

  return { factory, roster, motions, ledger, ballot, owner, other };
}

describe("CommunityFactory", function () {
  describe("constructor", function () {
    it("1. owner is set; communityCount starts at 0", async function () {
      const { factory, owner } = await loadFixture(deployFixture);
      expect(await factory.owner()).to.equal(owner.address);
      expect(await factory.communityCount()).to.equal(0n);
    });
  });

  describe("registerCommunity", function () {
    it("2. owner registers community; communityCount increments; getCommunity returns suite", async function () {
      const { factory, roster, motions, ledger, ballot, owner } = await loadFixture(deployFixture);

      const id = await factory.registerCommunity.staticCall(
        "Oak Creek HOA",
        await roster.getAddress(),
        await motions.getAddress(),
        await ledger.getAddress(),
        await ballot.getAddress()
      );
      expect(id).to.equal(1n);

      await factory.registerCommunity(
        "Oak Creek HOA",
        await roster.getAddress(),
        await motions.getAddress(),
        await ledger.getAddress(),
        await ballot.getAddress()
      );

      expect(await factory.communityCount()).to.equal(1n);

      const suite = await factory.getCommunity(1);
      expect(suite.communityId).to.equal(1n);
      expect(suite.name).to.equal("Oak Creek HOA");
      expect(suite.roster).to.equal(await roster.getAddress());
      expect(suite.motions).to.equal(await motions.getAddress());
      expect(suite.ledger).to.equal(await ledger.getAddress());
      expect(suite.ballot).to.equal(await ballot.getAddress());
      expect(suite.active).to.equal(true);
    });

    it("3. emits CommunityRegistered with all suite addresses", async function () {
      const { factory, roster, motions, ledger, ballot, owner } = await loadFixture(deployFixture);
      await expect(
        factory.registerCommunity(
          "Oak Creek HOA",
          await roster.getAddress(),
          await motions.getAddress(),
          await ledger.getAddress(),
          await ballot.getAddress()
        )
      ).to.emit(factory, "CommunityRegistered")
       .withArgs(
         1n,
         "Oak Creek HOA",
         await roster.getAddress(),
         await motions.getAddress(),
         await ledger.getAddress(),
         await ballot.getAddress()
       );
    });

    it("4. non-owner cannot register — OwnableUnauthorizedAccount revert", async function () {
      const { factory, roster, motions, ledger, ballot, other } = await loadFixture(deployFixture);
      await expect(
        factory.connect(other).registerCommunity(
          "Unauthorized HOA",
          await roster.getAddress(),
          await motions.getAddress(),
          await ledger.getAddress(),
          await ballot.getAddress()
        )
      ).to.be.revertedWithCustomError(factory, "OwnableUnauthorizedAccount");
    });

    it("5. reverts 'Name required' for empty name", async function () {
      const { factory, roster, motions, ledger, ballot, owner } = await loadFixture(deployFixture);
      await expect(
        factory.registerCommunity(
          "",
          await roster.getAddress(),
          await motions.getAddress(),
          await ledger.getAddress(),
          await ballot.getAddress()
        )
      ).to.be.revertedWith("Name required");
    });

    it("6. reverts on zero address for any suite component", async function () {
      const { factory, roster, motions, ledger, ballot } = await loadFixture(deployFixture);
      await expect(
        factory.registerCommunity("N", ethers.ZeroAddress, await motions.getAddress(), await ledger.getAddress(), await ballot.getAddress())
      ).to.be.revertedWith("Roster required");
      await expect(
        factory.registerCommunity("N", await roster.getAddress(), ethers.ZeroAddress, await ledger.getAddress(), await ballot.getAddress())
      ).to.be.revertedWith("Motions required");
      await expect(
        factory.registerCommunity("N", await roster.getAddress(), await motions.getAddress(), ethers.ZeroAddress, await ballot.getAddress())
      ).to.be.revertedWith("Ledger required");
      await expect(
        factory.registerCommunity("N", await roster.getAddress(), await motions.getAddress(), await ledger.getAddress(), ethers.ZeroAddress)
      ).to.be.revertedWith("Ballot required");
    });

    it("7. multiple communities get sequential ids with independent records", async function () {
      const { factory, roster, motions, ledger, ballot, owner } = await loadFixture(deployFixture);
      const r = await roster.getAddress();
      const m = await motions.getAddress();
      const l = await ledger.getAddress();
      const b = await ballot.getAddress();

      await factory.registerCommunity("Community A", r, m, l, b);
      await factory.registerCommunity("Community B", r, m, l, b);
      await factory.registerCommunity("Community C", r, m, l, b);

      expect(await factory.communityCount()).to.equal(3n);
      expect((await factory.getCommunity(1)).name).to.equal("Community A");
      expect((await factory.getCommunity(2)).name).to.equal("Community B");
      expect((await factory.getCommunity(3)).name).to.equal("Community C");
    });
  });

  describe("deactivateCommunity", function () {
    it("8. owner can deactivate; active becomes false; emits CommunityDeactivated", async function () {
      const { factory, roster, motions, ledger, ballot } = await loadFixture(deployFixture);
      await factory.registerCommunity(
        "Oak Creek HOA",
        await roster.getAddress(), await motions.getAddress(),
        await ledger.getAddress(), await ballot.getAddress()
      );
      await expect(factory.deactivateCommunity(1))
        .to.emit(factory, "CommunityDeactivated")
        .withArgs(1n);
      expect((await factory.getCommunity(1)).active).to.equal(false);
    });

    it("9. non-owner cannot deactivate", async function () {
      const { factory, roster, motions, ledger, ballot, other } = await loadFixture(deployFixture);
      await factory.registerCommunity(
        "N",
        await roster.getAddress(), await motions.getAddress(),
        await ledger.getAddress(), await ballot.getAddress()
      );
      await expect(factory.connect(other).deactivateCommunity(1))
        .to.be.revertedWithCustomError(factory, "OwnableUnauthorizedAccount");
    });

    it("10. reverts 'Community not found' for unknown id", async function () {
      const { factory } = await loadFixture(deployFixture);
      await expect(factory.deactivateCommunity(999))
        .to.be.revertedWith("Community not found");
    });
  });

  describe("getCommunity", function () {
    it("11. reverts 'Community not found' for id 0 or unregistered id", async function () {
      const { factory } = await loadFixture(deployFixture);
      await expect(factory.getCommunity(0)).to.be.revertedWith("Community not found");
      await expect(factory.getCommunity(999)).to.be.revertedWith("Community not found");
    });
  });
});
