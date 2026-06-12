// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title UnitRoster
 * @notice Per-community identity registry. One credential per unit; PII lives
 *         off-chain. The chain stores only hashed identities and role grants.
 *
 * Roles
 * -------
 * DEFAULT_ADMIN_ROLE  Platform deployer (CommunityFactory). Grants BOARD_ROLE
 *                     and RELAYER_ROLE; can revoke everything.
 * BOARD_ROLE          Board members. Can enroll / revoke units, grant
 *                     RESIDENT_ROLE to individual unit hashes.
 * RELAYER_ROLE        Backend service. Submits on-chain actions on behalf of
 *                     authenticated residents (gas sponsored by platform).
 */
contract UnitRoster is AccessControl {
    bytes32 public constant BOARD_ROLE   = keccak256("BOARD_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    struct Unit {
        bytes32 identityHash;   // keccak256(offchain PII) — never reverses to PII
        uint32  unitNumber;
        uint64  enrolledAt;
        bool    active;
    }

    // identityHash => Unit
    mapping(bytes32 => Unit) public units;
    // quick lookup: unitNumber => identityHash
    mapping(uint32 => bytes32) public unitToHash;

    uint32 public totalUnits;
    uint32 public activeUnits;

    string public communityName;

    event UnitEnrolled(bytes32 indexed identityHash, uint32 unitNumber, uint64 timestamp);
    event UnitRevoked(bytes32 indexed identityHash, uint32 unitNumber, uint64 timestamp);

    constructor(string memory _communityName, address _admin) {
        communityName = _communityName;
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
    }

    function enrollUnit(uint32 _unitNumber, bytes32 _identityHash)
        external
        onlyRole(BOARD_ROLE)
    {
        require(_identityHash != bytes32(0), "Invalid identity hash");
        require(!units[_identityHash].active, "Unit already enrolled");
        require(unitToHash[_unitNumber] == bytes32(0), "Unit number already taken");

        units[_identityHash] = Unit({
            identityHash: _identityHash,
            unitNumber:   _unitNumber,
            enrolledAt:   uint64(block.timestamp),
            active:       true
        });
        unitToHash[_unitNumber] = _identityHash;
        totalUnits++;
        activeUnits++;

        emit UnitEnrolled(_identityHash, _unitNumber, uint64(block.timestamp));
    }

    function revokeUnit(bytes32 _identityHash)
        external
        onlyRole(BOARD_ROLE)
    {
        require(units[_identityHash].active, "Unit not active");
        uint32 num = units[_identityHash].unitNumber;
        units[_identityHash].active = false;
        delete unitToHash[num];
        activeUnits--;

        emit UnitRevoked(_identityHash, num, uint64(block.timestamp));
    }

    function isEnrolled(bytes32 _identityHash) external view returns (bool) {
        return units[_identityHash].active;
    }

    function getUnit(bytes32 _identityHash) external view returns (Unit memory) {
        require(units[_identityHash].active, "Unit not found");
        return units[_identityHash];
    }
}
