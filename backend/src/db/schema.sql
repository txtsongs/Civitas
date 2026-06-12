-- Civitas off-chain database schema
-- Chain stores: hashes, outcomes, role grants, event logs
-- This DB stores: PII, roster, auth sessions, vote secrets, documents

CREATE TABLE IF NOT EXISTS communities (
    id            SERIAL PRIMARY KEY,
    chain_id      INTEGER    NOT NULL,  -- on-chain communityId
    name          TEXT       NOT NULL,
    network       TEXT       NOT NULL,  -- "base", "baseSepolia", "apothem"
    factory_addr  TEXT       NOT NULL,
    roster_addr   TEXT       NOT NULL,
    motions_addr  TEXT       NOT NULL,
    ledger_addr   TEXT       NOT NULL,
    ballot_addr   TEXT       NOT NULL,
    created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Unit owners — PII lives here, never on-chain
CREATE TABLE IF NOT EXISTS units (
    id             SERIAL PRIMARY KEY,
    community_id   INTEGER REFERENCES communities(id),
    unit_number    INTEGER    NOT NULL,
    owner_name     TEXT       NOT NULL,
    owner_email    TEXT       NOT NULL,
    identity_hash  TEXT       NOT NULL UNIQUE,  -- keccak256(community_id || unit_number || salt)
    enrolled_on_chain BOOLEAN DEFAULT FALSE,
    activated      BOOLEAN    DEFAULT FALSE,
    created_at     TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (community_id, unit_number)
);

-- Auth sessions
CREATE TABLE IF NOT EXISTS magic_link_tokens (
    id          SERIAL PRIMARY KEY,
    unit_id     INTEGER REFERENCES units(id),
    token_hash  TEXT    NOT NULL UNIQUE,    -- SHA-256 of the emailed token
    expires_at  TIMESTAMPTZ NOT NULL,
    used        BOOLEAN     DEFAULT FALSE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    id          TEXT PRIMARY KEY,           -- random UUID
    unit_id     INTEGER REFERENCES units(id),
    role        TEXT    NOT NULL,           -- "board" | "resident"
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Vote secrets — the backend holds the mapping receiptHash -> choiceIndex
-- This is the only place where votes are linkable to choices.
-- Access is strictly controlled: only the tally service reads this.
CREATE TABLE IF NOT EXISTS vote_records (
    id            SERIAL PRIMARY KEY,
    ballot_id     INTEGER    NOT NULL,       -- on-chain ballotId
    community_id  INTEGER REFERENCES communities(id),
    unit_id       INTEGER REFERENCES units(id),
    receipt_hash  TEXT       NOT NULL UNIQUE, -- what's on-chain (keccak256 of secret)
    choice_index  INTEGER    NOT NULL,
    voted_at      TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (ballot_id, unit_id)
);

-- Certification artifacts — generated after ballot close
CREATE TABLE IF NOT EXISTS ballot_certifications (
    id            SERIAL PRIMARY KEY,
    ballot_id     INTEGER    NOT NULL,
    community_id  INTEGER REFERENCES communities(id),
    tally_hash    TEXT       NOT NULL,        -- keccak256 commitment submitted on-chain
    pdf_path      TEXT,                       -- generated PDF artifact path
    certified_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_units_community        ON units(community_id);
CREATE INDEX IF NOT EXISTS idx_units_identity_hash    ON units(identity_hash);
CREATE INDEX IF NOT EXISTS idx_vote_records_ballot    ON vote_records(ballot_id, community_id);
CREATE INDEX IF NOT EXISTS idx_sessions_unit          ON sessions(unit_id);
