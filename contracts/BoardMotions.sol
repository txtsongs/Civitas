// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title BoardMotions
 * @notice Tamper-proof board commitment registry. Every state transition emits
 *         an event — the on-chain event log IS the audit trail. Nothing is
 *         deletable; status transitions are one-directional where noted.
 *
 * Residents see this as a "scoreboard" of what the board committed to do and
 * whether they did it. Never expose motionId as a "transaction" in the UI.
 */
contract BoardMotions is AccessControl {
    bytes32 public constant BOARD_ROLE   = keccak256("BOARD_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    enum MotionStatus {
        Proposed,    // recorded, not yet voted on / adopted
        Adopted,     // board formally adopted it
        InProgress,  // work underway
        Fulfilled,   // commitment kept
        Failed       // commitment broken / abandoned
    }

    struct Motion {
        uint256   id;
        string    title;
        string    motionText;      // verbatim commitment text — immutable after recording
        string    category;        // e.g. "Infrastructure", "Finance", "Rules"
        string    mover;           // board member name (off-chain PII; board enters)
        uint64    recordedAt;
        uint64    deadline;        // unix timestamp; 0 = no deadline
        string    evidenceHash;    // SHA-256 of supporting document (IPFS or S3)
        MotionStatus status;
    }

    mapping(uint256 => Motion) public motions;
    uint256 public motionCount;

    string public communityName;

    event MotionRecorded(
        uint256 indexed id,
        string  title,
        string  category,
        uint64  deadline,
        uint64  timestamp
    );
    event MotionStatusUpdated(
        uint256 indexed id,
        MotionStatus    oldStatus,
        MotionStatus    newStatus,
        string          evidenceHash,
        uint64          timestamp
    );

    constructor(string memory _communityName, address _admin) {
        communityName = _communityName;
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
    }

    function recordMotion(
        string memory _title,
        string memory _motionText,
        string memory _category,
        string memory _mover,
        uint64        _deadline,
        string memory _evidenceHash
    ) external onlyRole(BOARD_ROLE) returns (uint256) {
        require(bytes(_title).length > 0,      "Title required");
        require(bytes(_motionText).length > 0, "Motion text required");

        motionCount++;
        motions[motionCount] = Motion({
            id:           motionCount,
            title:        _title,
            motionText:   _motionText,
            category:     _category,
            mover:        _mover,
            recordedAt:   uint64(block.timestamp),
            deadline:     _deadline,
            evidenceHash: _evidenceHash,
            status:       MotionStatus.Proposed
        });

        emit MotionRecorded(
            motionCount, _title, _category, _deadline, uint64(block.timestamp)
        );
        return motionCount;
    }

    function updateStatus(
        uint256      _id,
        MotionStatus _newStatus,
        string memory _evidenceHash
    ) external onlyRole(BOARD_ROLE) {
        require(motions[_id].id != 0, "Motion does not exist");
        MotionStatus old = motions[_id].status;
        require(_newStatus != old, "Status unchanged");
        // Fulfilled and Failed are terminal — cannot transition out
        require(
            old != MotionStatus.Fulfilled && old != MotionStatus.Failed,
            "Terminal status cannot change"
        );

        motions[_id].status = _newStatus;
        if (bytes(_evidenceHash).length > 0) {
            motions[_id].evidenceHash = _evidenceHash;
        }

        emit MotionStatusUpdated(_id, old, _newStatus, _evidenceHash, uint64(block.timestamp));
    }

    function getMotion(uint256 _id) external view returns (Motion memory) {
        require(motions[_id].id != 0, "Motion does not exist");
        return motions[_id];
    }
}
