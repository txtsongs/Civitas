require("dotenv").config({ path: require("path").join(__dirname, "../../.env") });

const express = require("express");
const cors    = require("cors");
const db      = require("./db");
const authSvc = require("./services/auth");
const { requireAuth } = require("./middleware/auth");

const adminRoutes    = require("./routes/admin");
const residentRoutes = require("./routes/resident");
const publicRoutes   = require("./routes/public");

const app  = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:3000" }));
app.use(express.json());

// ── Auth endpoints (no middleware) ────────────────────────────────────────

// Step 1: resident requests a magic link by email
app.post("/api/auth/request-link", async (req, res) => {
  try {
    const { email, communityId } = req.body;
    if (!email || !communityId) {
      return res.status(400).json({ error: "email and communityId required" });
    }
    const result = await authSvc.generateMagicLink(communityId, email);
    if (!result) {
      // Don't reveal whether the email exists
      return res.json({ sent: true });
    }

    // In production: send result.token via email with a link like:
    //   https://app.civitas.ca/auth/verify?token=<token>&c=<communityId>
    // In dev: return the token directly
    const isDev = process.env.NODE_ENV !== "production";
    res.json({ sent: true, ...(isDev ? { devToken: result.token } : {}) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not send link" });
  }
});

// Step 2: resident clicks the link, exchanges token for session
app.post("/api/auth/verify", async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: "token required" });

    const result = await authSvc.exchangeToken(token);
    res.json({ sessionToken: result.sessionToken, role: result.role });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

// GET /api/auth/me — return session info
app.get("/api/auth/me", requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query(
      "SELECT unit_number, owner_name FROM units WHERE id = $1",
      [req.session.unitId]
    );
    if (!rows.length) return res.status(404).json({ error: "Unit not found" });
    res.json({ unitNumber: rows[0].unit_number, name: rows[0].owner_name, role: req.session.role });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Mounted routers ───────────────────────────────────────────────────────

app.use("/api/admin",    adminRoutes);
app.use("/api/resident", residentRoutes);
app.use("/api/verify",   publicRoutes);

// ── Health check ──────────────────────────────────────────────────────────

app.get("/health", (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Civitas backend running on http://localhost:${PORT}`);
});

module.exports = app;
