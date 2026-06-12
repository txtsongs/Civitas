// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title CommunityFactory
 * @notice Community registry and role-wiring hub. Contracts for each community
 *         are deployed individually by the deployment script, then registered
 *         here via `registerCommunity`. The factory acts as the canonical
 *         on-chain index of all community suites.
 *
 * This registry pattern keeps the factory well under the 24 KB EIP-170 limit
 * while still providing a single discovery point for all communities.
 *
 * Role wiring is done off-chain (deployment script grants BOARD_ROLE /
 * RELAYER_ROLE on each contract directly after deploy). The factory records
 * which addresses belong to which community.
 */
contract CommunityFactory is Ownable {
    struct CommunitySuite {
        uint256 communityId;
        string  name;
        address roster;
        address motions;
        address ledger;
        address ballot;
        uint64  createdAt;
        bool    active;
    }

    mapping(uint256 => CommunitySuite) public communities;
    uint256 public communityCount;

    event CommunityRegistered(
        uint256 indexed communityId,
        string          name,
        address         roster,
        address         motions,
        address         ledger,
        address         ballot
    );
    event CommunityDeactivated(uint256 indexed communityId);

    constructor(address _owner) Ownable(_owner) {}

    /**
     * @notice Register a pre-deployed community suite.
     * @param _name     Human-readable community name
     * @param _roster   Deployed UnitRoster address
     * @param _motions  Deployed BoardMotions address
     * @param _ledger   Deployed Ledger address
     * @param _ballot   Deployed Ballot address
     */
    function registerCommunity(
        string  memory _name,
        address        _roster,
        address        _motions,
        address        _ledger,
        address        _ballot
    ) external onlyOwner returns (uint256 communityId) {
        require(bytes(_name).length > 0, "Name required");
        require(_roster  != address(0),  "Roster required");
        require(_motions != address(0),  "Motions required");
        require(_ledger  != address(0),  "Ledger required");
        require(_ballot  != address(0),  "Ballot required");

        communityId = ++communityCount;
        communities[communityId] = CommunitySuite({
            communityId: communityId,
            name:        _name,
            roster:      _roster,
            motions:     _motions,
            ledger:      _ledger,
            ballot:      _ballot,
            createdAt:   uint64(block.timestamp),
            active:      true
        });

        emit CommunityRegistered(communityId, _name, _roster, _motions, _ledger, _ballot);
    }

    function deactivateCommunity(uint256 _communityId) external onlyOwner {
        require(communities[_communityId].communityId != 0, "Community not found");
        communities[_communityId].active = false;
        emit CommunityDeactivated(_communityId);
    }

    function getCommunity(uint256 _communityId)
        external
        view
        returns (CommunitySuite memory)
    {
        require(communities[_communityId].communityId != 0, "Community not found");
        return communities[_communityId];
    }
}
