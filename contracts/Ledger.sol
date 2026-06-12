// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title Ledger
 * @notice Budget and spending transparency registry. Every expenditure is
 *         permanently recorded with a document hash; nothing is editable or
 *         deletable after recording.
 *
 * In the resident UI this reads like a bank statement — date, vendor, amount,
 * category. A "verified" checkmark on each row links to the on-chain entry.
 * The word "blockchain" never appears in the UI copy.
 */
contract Ledger is AccessControl {
    bytes32 public constant BOARD_ROLE   = keccak256("BOARD_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    enum EntryType { Budget, Expenditure }

    struct LedgerEntry {
        uint256   id;
        EntryType entryType;
        string    category;        // e.g. "Landscaping", "Insurance", "Repairs"
        string    description;
        uint256   amountCents;     // avoid float; currency stored off-chain (CAD/USD)
        string    vendor;
        string    documentHash;    // SHA-256 of invoice/receipt
        address   recordedBy;
        uint64    recordedAt;
        uint64    periodStart;     // fiscal period (optional; 0 = not set)
        uint64    periodEnd;
    }

    mapping(uint256 => LedgerEntry) public entries;
    uint256 public entryCount;
    uint256 public totalBudgetedCents;
    uint256 public totalSpentCents;

    string public communityName;

    event EntryRecorded(
        uint256 indexed id,
        EntryType       entryType,
        string          category,
        uint256         amountCents,
        string          vendor,
        uint64          timestamp
    );

    constructor(string memory _communityName, address _admin) {
        communityName = _communityName;
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
    }

    function recordEntry(
        EntryType     _entryType,
        string memory _category,
        string memory _description,
        uint256       _amountCents,
        string memory _vendor,
        string memory _documentHash,
        uint64        _periodStart,
        uint64        _periodEnd
    ) external onlyRole(BOARD_ROLE) returns (uint256) {
        require(bytes(_category).length > 0,    "Category required");
        require(bytes(_description).length > 0, "Description required");
        require(_amountCents > 0,               "Amount must be positive");

        entryCount++;
        entries[entryCount] = LedgerEntry({
            id:            entryCount,
            entryType:     _entryType,
            category:      _category,
            description:   _description,
            amountCents:   _amountCents,
            vendor:        _vendor,
            documentHash:  _documentHash,
            recordedBy:    msg.sender,
            recordedAt:    uint64(block.timestamp),
            periodStart:   _periodStart,
            periodEnd:     _periodEnd
        });

        if (_entryType == EntryType.Budget) {
            totalBudgetedCents += _amountCents;
        } else {
            totalSpentCents += _amountCents;
        }

        emit EntryRecorded(
            entryCount, _entryType, _category, _amountCents, _vendor, uint64(block.timestamp)
        );
        return entryCount;
    }

    function getEntry(uint256 _id) external view returns (LedgerEntry memory) {
        require(entries[_id].id != 0, "Entry does not exist");
        return entries[_id];
    }
}
