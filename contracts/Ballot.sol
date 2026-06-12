// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title Ballot
 * @notice Sealed-tally resident voting. Choice data is never stored on-chain
 *         during an active ballot — only receipt hashes (commitments). The
 *         board records the final tally after closing; any resident can verify
 *         their receipt hash appears in the on-chain record.
 *
 * This prevents live-tally visibility, which changes voting behavior and fails
 * most governance review standards.
 *
 * Flow
 * ----
 * 1. BOARD calls createBallot with choices, quorum %, pass threshold %, and timing.
 * 2. Residents vote via the relayer: castVote(ballotId, unitHash, receiptHash).
 *    receiptHash = keccak256(secret) where secret is known only to the backend.
 *    No choice data touches the chain.
 * 3. After endTime, BOARD calls closeBallot.
 * 4. BOARD calls recordTally with per-choice counts and a tally hash that
 *    commits to the full revealed vote list. Sum of counts must equal totalVotesCast.
 * 5. BOARD calls certifyBallot, which sets resultsPublic = true.
 *
 * Quorum/pass rules
 * -----------------
 * quorumPercent:   minimum participation (totalVotesCast / registeredUnits * 100).
 *                  0 = no quorum required.
 * passThreshold:   minimum winning percentage of votes cast for the leading choice
 *                  to be considered "passed". 50 = simple majority. 67 = supermajority.
 *
 * Ballot types (informational, does not gate contract logic)
 * -----------------------------------------------------------
 * 0 = BoardElection | 1 = BudgetApproval | 2 = RuleChange | 3 = General
 */
contract Ballot is AccessControl {
    bytes32 public constant BOARD_ROLE   = keccak256("BOARD_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    enum BallotStatus {
        Setup,      // created; not yet open
        Active,     // voting window open
        Closed,     // window elapsed; tally not yet recorded
        Tallied,    // tally recorded; not yet certified
        Certified   // final; results public
    }

    struct BallotMeta {
        uint256      id;
        string       title;
        string       description;
        uint8        ballotType;
        string[]     choices;
        uint64       startTime;
        uint64       endTime;
        uint32       registeredUnits;   // snapshot at ballot creation
        uint32       quorumPercent;     // 0–100
        uint32       passThreshold;     // 0–100; 50 = simple majority
        uint32       totalVotesCast;
        BallotStatus status;
        bool         resultsPublic;
        uint256[]    tallyChoiceCounts; // populated by recordTally
        bytes32      tallyHash;         // keccak256 commitment to full vote list
        bool         passed;            // computed at certify
    }

    mapping(uint256 => BallotMeta)           public ballots;
    // ballotId => unitHash => voted
    mapping(uint256 => mapping(bytes32 => bool)) public hasVoted;
    // ballotId => list of on-chain receipt hashes
    mapping(uint256 => bytes32[])            public receiptHashes;

    uint256 public ballotCount;

    string public communityName;

    event BallotCreated(
        uint256 indexed id,
        string          title,
        uint8           ballotType,
        uint64          startTime,
        uint64          endTime
    );
    event VoteCast(
        uint256 indexed ballotId,
        bytes32 indexed unitHash,
        bytes32         receiptHash,
        uint64          timestamp
    );
    event BallotClosed(uint256 indexed ballotId, uint32 totalVotesCast, uint64 timestamp);
    event TallyRecorded(uint256 indexed ballotId, uint256[] choiceCounts, bytes32 tallyHash);
    event BallotCertified(uint256 indexed ballotId, bool passed, uint64 timestamp);

    constructor(string memory _communityName, address _admin) {
        communityName = _communityName;
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
    }

    // -------------------------------------------------------------------------
    // Board: ballot lifecycle
    // -------------------------------------------------------------------------

    function createBallot(
        string   memory _title,
        string   memory _description,
        uint8           _ballotType,
        string[] memory _choices,
        uint64          _startTime,
        uint64          _endTime,
        uint32          _registeredUnits,
        uint32          _quorumPercent,
        uint32          _passThreshold
    ) external onlyRole(BOARD_ROLE) returns (uint256) {
        require(bytes(_title).length > 0,   "Title required");
        require(_choices.length >= 2,        "At least 2 choices required");
        require(_endTime > _startTime,       "End must be after start");
        require(_startTime > block.timestamp,"Start must be in future");
        require(_quorumPercent  <= 100,      "Quorum out of range");
        require(_passThreshold  <= 100,      "Threshold out of range");
        require(_registeredUnits > 0,        "No registered units");

        ballotCount++;
        BallotMeta storage b = ballots[ballotCount];
        b.id              = ballotCount;
        b.title           = _title;
        b.description     = _description;
        b.ballotType      = _ballotType;
        b.choices         = _choices;
        b.startTime       = _startTime;
        b.endTime         = _endTime;
        b.registeredUnits = _registeredUnits;
        b.quorumPercent   = _quorumPercent;
        b.passThreshold   = _passThreshold;
        b.status          = BallotStatus.Setup;
        b.resultsPublic   = false;

        emit BallotCreated(ballotCount, _title, _ballotType, _startTime, _endTime);
        return ballotCount;
    }

    function openBallot(uint256 _ballotId) external onlyRole(BOARD_ROLE) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,                            "Ballot does not exist");
        require(b.status == BallotStatus.Setup,        "Not in setup");
        b.status = BallotStatus.Active;
    }

    function closeBallot(uint256 _ballotId) external onlyRole(BOARD_ROLE) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,                             "Ballot does not exist");
        require(b.status == BallotStatus.Active,        "Not active");
        require(block.timestamp > b.endTime,           "Voting period not ended");
        b.status = BallotStatus.Closed;
        emit BallotClosed(_ballotId, b.totalVotesCast, uint64(block.timestamp));
    }

    // -------------------------------------------------------------------------
    // Relayer: cast votes on behalf of authenticated residents
    // -------------------------------------------------------------------------

    /**
     * @param _ballotId   Target ballot
     * @param _unitHash   keccak256(offchain unit identifier) — one vote per unit
     * @param _receiptHash keccak256(secret) — commitment; secret never on-chain
     */
    function castVote(
        uint256 _ballotId,
        bytes32 _unitHash,
        bytes32 _receiptHash
    ) external onlyRole(RELAYER_ROLE) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,                              "Ballot does not exist");
        require(b.status == BallotStatus.Active,         "Ballot not active");
        require(block.timestamp >= b.startTime,         "Voting not started");
        require(block.timestamp <= b.endTime,           "Voting ended");
        require(!hasVoted[_ballotId][_unitHash],        "Unit already voted");
        require(_unitHash    != bytes32(0),             "Invalid unit hash");
        require(_receiptHash != bytes32(0),             "Invalid receipt hash");

        hasVoted[_ballotId][_unitHash] = true;
        b.totalVotesCast++;
        receiptHashes[_ballotId].push(_receiptHash);

        emit VoteCast(_ballotId, _unitHash, _receiptHash, uint64(block.timestamp));
    }

    // -------------------------------------------------------------------------
    // Board: tally and certify
    // -------------------------------------------------------------------------

    /**
     * @param _choiceCounts  Per-choice vote totals; must sum to totalVotesCast
     * @param _tallyHash     keccak256 commitment to the full revealed vote list
     *                       (computed off-chain; lets anyone re-verify)
     */
    function recordTally(
        uint256          _ballotId,
        uint256[] memory _choiceCounts,
        bytes32          _tallyHash
    ) external onlyRole(BOARD_ROLE) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,                               "Ballot does not exist");
        require(b.status == BallotStatus.Closed,          "Ballot not closed");
        require(_choiceCounts.length == b.choices.length, "Choice count mismatch");

        uint256 total;
        for (uint256 i; i < _choiceCounts.length; i++) {
            total += _choiceCounts[i];
        }
        require(total == b.totalVotesCast, "Tally does not match cast count");

        b.tallyChoiceCounts = _choiceCounts;
        b.tallyHash         = _tallyHash;
        b.status            = BallotStatus.Tallied;

        emit TallyRecorded(_ballotId, _choiceCounts, _tallyHash);
    }

    function certifyBallot(uint256 _ballotId) external onlyRole(BOARD_ROLE) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,                               "Ballot does not exist");
        require(b.status == BallotStatus.Tallied,         "Tally not recorded");

        bool quorumMet = b.quorumPercent == 0 ||
            (uint256(b.totalVotesCast) * 100 >= uint256(b.registeredUnits) * b.quorumPercent);

        bool passed = false;
        if (quorumMet && b.totalVotesCast > 0) {
            uint256 maxVotes;
            for (uint256 i; i < b.tallyChoiceCounts.length; i++) {
                if (b.tallyChoiceCounts[i] > maxVotes) maxVotes = b.tallyChoiceCounts[i];
            }
            passed = (maxVotes * 100 >= uint256(b.totalVotesCast) * b.passThreshold);
        }

        b.passed        = passed;
        b.resultsPublic = true;
        b.status        = BallotStatus.Certified;

        emit BallotCertified(_ballotId, passed, uint64(block.timestamp));
    }

    // -------------------------------------------------------------------------
    // View helpers
    // -------------------------------------------------------------------------

    function getChoices(uint256 _ballotId) external view returns (string[] memory) {
        require(ballots[_ballotId].id != 0, "Ballot does not exist");
        return ballots[_ballotId].choices;
    }

    function getTally(uint256 _ballotId) external view returns (uint256[] memory) {
        BallotMeta storage b = ballots[_ballotId];
        require(b.id != 0,           "Ballot does not exist");
        require(b.resultsPublic,     "Results not yet public");
        return b.tallyChoiceCounts;
    }

    function getReceiptHashes(uint256 _ballotId) external view returns (bytes32[] memory) {
        require(ballots[_ballotId].id != 0, "Ballot does not exist");
        return receiptHashes[_ballotId];
    }

    function verifyReceipt(uint256 _ballotId, bytes32 _receiptHash) external view returns (bool) {
        bytes32[] storage hashes = receiptHashes[_ballotId];
        for (uint256 i; i < hashes.length; i++) {
            if (hashes[i] == _receiptHash) return true;
        }
        return false;
    }

    function getBallot(uint256 _ballotId) external view returns (BallotMeta memory) {
        require(ballots[_ballotId].id != 0, "Ballot does not exist");
        return ballots[_ballotId];
    }
}
