/**
 * Session authentication middleware.
 * Residents authenticate via email magic-link → receive a JWT session token.
 * No wallet addresses or blockchain concepts appear in auth flows.
 */
const jwt = require("jsonwebtoken");
const db  = require("../db");

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token  = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) return res.status(401).json({ error: "Authentication required" });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Invalid or expired session" });
  }

  req.session = { unitId: payload.unitId, role: payload.role, communityId: payload.communityId };
  next();
}

function requireBoard(req, res, next) {
  requireAuth(req, res, () => {
    if (req.session.role !== "board") {
      return res.status(403).json({ error: "Board access required" });
    }
    next();
  });
}

module.exports = { requireAuth, requireBoard };
