/**
 * Authentication service — magic-link flow, session management.
 * No wallet or blockchain vocabulary exposed.
 */
const crypto = require("crypto");
const jwt    = require("jsonwebtoken");
const db     = require("../db");

const TOKEN_TTL_MS   = 15 * 60 * 1000; // 15 minutes
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days

/**
 * Generate a magic-link token for the unit owner at the given email.
 * In production, the caller sends this token in the magic-link email.
 * Returns { token } — the raw token to embed in the email link.
 */
async function generateMagicLink(communityId, email) {
  const { rows } = await db.query(
    "SELECT id, unit_number, owner_name FROM units WHERE community_id = $1 AND owner_email = $2 AND activated = true",
    [communityId, email.toLowerCase()]
  );
  if (!rows.length) return null; // email not found — don't reveal existence

  const unit  = rows[0];
  const token = crypto.randomBytes(32).toString("hex");
  const hash  = crypto.createHash("sha256").update(token).digest("hex");

  await db.query(
    `INSERT INTO magic_link_tokens (unit_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [unit.id, hash, new Date(Date.now() + TOKEN_TTL_MS)]
  );

  return { token, unitId: unit.id, ownerName: unit.owner_name };
}

/**
 * Exchange a magic-link token for a session JWT.
 * Returns { sessionToken, role } or throws.
 */
async function exchangeToken(rawToken) {
  const hash = crypto.createHash("sha256").update(rawToken).digest("hex");

  const { rows } = await db.query(
    `SELECT mlt.id, mlt.unit_id, mlt.expires_at, mlt.used,
            u.community_id, u.identity_hash,
            EXISTS(SELECT 1 FROM sessions s JOIN units u2 ON s.unit_id = u2.id
                   WHERE u2.identity_hash = u.identity_hash AND s.role = 'board'
                     AND s.expires_at > NOW()) AS is_board
     FROM magic_link_tokens mlt
     JOIN units u ON mlt.unit_id = u.id
     WHERE mlt.token_hash = $1`,
    [hash]
  );

  if (!rows.length) throw new Error("Invalid token");
  const row = rows[0];
  if (row.used)                              throw new Error("Token already used");
  if (new Date(row.expires_at) < new Date()) throw new Error("Token expired");

  await db.query("UPDATE magic_link_tokens SET used = true WHERE id = $1", [row.id]);

  const role = row.is_board ? "board" : "resident";
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.query(
    "INSERT INTO sessions (id, unit_id, role, expires_at) VALUES ($1, $2, $3, $4)",
    [sessionId, row.unit_id, role, expiresAt]
  );

  const sessionToken = jwt.sign(
    { unitId: row.unit_id, communityId: row.community_id, role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  return { sessionToken, role };
}

module.exports = { generateMagicLink, exchangeToken };
