import { useState } from "react";
import Nav from "../../components/Nav";
import { resident } from "../../lib/api";

export default function Records() {
  const [motionId,  setMotionId]  = useState("");
  const [motion,    setMotion]    = useState(null);
  const [entryId,   setEntryId]   = useState("");
  const [entry,     setEntry]     = useState(null);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState("");

  const STATUS_COLORS = {
    Proposed:   "badge-blue",
    Adopted:    "badge-green",
    InProgress: "badge-yellow",
    Fulfilled:  "badge-green",
    Failed:     "badge-red",
  };

  async function fetchMotion(e) {
    e.preventDefault();
    setLoading(true); setError(""); setMotion(null);
    try {
      const data = await resident.getMotion(parseInt(motionId, 10));
      setMotion(data.motion);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function fetchEntry(e) {
    e.preventDefault();
    setLoading(true); setError(""); setEntry(null);
    try {
      const data = await resident.getLedgerEntry(parseInt(entryId, 10));
      setEntry(data.entry);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(ts) {
    if (!ts) return "—";
    return new Date(ts * 1000).toLocaleDateString("en-CA", { dateStyle: "medium" });
  }

  function formatDollars(cents) {
    return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);
  }

  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>Community Records</h1>
          <p>Every record below is permanently stored. The <span className="verified-mark">✓ verified</span> mark means the entry is on the public ledger and cannot be changed.</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <div className="grid grid-2">
          {/* Board Motions */}
          <div className="card">
            <h2>Board Commitments</h2>
            <form onSubmit={fetchMotion} className="flex gap-4 items-center mb-4">
              <input
                type="number" min="1"
                value={motionId}
                onChange={e => setMotionId(e.target.value)}
                placeholder="Motion #"
                required
                style={{ width: 100 }}
              />
              <button type="submit" className="btn btn-outline btn-sm" disabled={loading}>Look up</button>
            </form>

            {motion && (
              <div>
                <div className="flex justify-between items-center mb-4">
                  <h3>{motion.title}</h3>
                  <span className={`badge ${STATUS_COLORS[motion.status] || "badge-gray"}`}>{motion.status}</span>
                </div>
                <p style={{ fontSize: 14, marginBottom: 12, lineHeight: 1.6 }}>{motion.motionText}</p>
                <div className="text-muted">
                  <div>Category: {motion.category}</div>
                  {motion.mover && <div>Moved by: {motion.mover}</div>}
                  <div>Recorded: {formatDate(motion.recordedAt)}</div>
                  {motion.deadline > 0 && <div>Deadline: {formatDate(motion.deadline)}</div>}
                  {motion.evidenceHash && (
                    <div style={{ marginTop: 6 }}>
                      <span className="verified-mark">✓ verified</span>{" "}
                      <span style={{ fontSize: 12, fontFamily: "monospace" }}>{motion.evidenceHash.slice(0, 20)}…</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Spending Ledger */}
          <div className="card">
            <h2>Spending Ledger</h2>
            <form onSubmit={fetchEntry} className="flex gap-4 items-center mb-4">
              <input
                type="number" min="1"
                value={entryId}
                onChange={e => setEntryId(e.target.value)}
                placeholder="Entry #"
                required
                style={{ width: 100 }}
              />
              <button type="submit" className="btn btn-outline btn-sm" disabled={loading}>Look up</button>
            </form>

            {entry && (
              <div>
                <div className="flex justify-between items-center mb-4">
                  <h3>{entry.description}</h3>
                  <span className={`badge ${entry.entryType === "Budget" ? "badge-blue" : "badge-green"}`}>{entry.entryType}</span>
                </div>
                <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>
                  {formatDollars(entry.amountCents)}
                </div>
                <div className="text-muted">
                  <div>Category: {entry.category}</div>
                  {entry.vendor && <div>Vendor: {entry.vendor}</div>}
                  <div>Recorded: {formatDate(entry.recordedAt)}</div>
                  {entry.periodStart > 0 && (
                    <div>Period: {formatDate(entry.periodStart)} – {formatDate(entry.periodEnd)}</div>
                  )}
                  {entry.documentHash && (
                    <div style={{ marginTop: 6 }}>
                      <span className="verified-mark">✓ verified</span>{" "}
                      <span style={{ fontSize: 12, fontFamily: "monospace" }}>{entry.documentHash.slice(0, 20)}…</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
