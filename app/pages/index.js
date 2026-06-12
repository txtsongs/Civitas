import { useState } from "react";
import { pub } from "../lib/api";

/**
 * Public verification page — no authentication required.
 * Anyone (residents, prospective buyers, lawyers) can verify records here.
 * This is where the blockchain appears: it's the proof layer, not the UX.
 */
export default function PublicVerification() {
  const [communityId, setCommunityId] = useState("");
  const [community,   setCommunity]   = useState(null);
  const [ballotId,    setBallotId]    = useState("");
  const [ballot,      setBallot]      = useState(null);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState("");

  async function fetchCommunity(e) {
    e.preventDefault();
    setLoading(true); setError(""); setCommunity(null); setBallot(null);
    try {
      const data = await pub.getCommunity(communityId);
      setCommunity(data);
    } catch (err) {
      setError("Community not found.");
    } finally {
      setLoading(false);
    }
  }

  async function fetchBallot(e) {
    e.preventDefault();
    setLoading(true); setError(""); setBallot(null);
    try {
      const data = await pub.getBallot(communityId, ballotId);
      setBallot(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const b = ballot?.ballot;
  const v = ballot?.verification;

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb" }}>
      <nav style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "0 24px", height: 56, display: "flex", alignItems: "center", gap: 24 }}>
        <span style={{ fontWeight: 700, fontSize: 18, color: "#1a56db" }}>Civitas</span>
        <span style={{ color: "#4b5563", fontSize: 14 }}>Public Verification</span>
        <div style={{ flex: 1 }} />
        <a href="/auth/login" style={{ fontSize: 14, color: "#1a56db" }}>Sign in as resident →</a>
      </nav>

      <div style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px" }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 8 }}>Verify Community Records</h1>
        <p style={{ color: "#4b5563", marginBottom: 32 }}>
          Look up any community&apos;s votes and spending records. No account required — records are public by design.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        {/* Community lookup */}
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>Find a Community</h2>
          <form onSubmit={fetchCommunity} style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <input
              type="number" min="1"
              value={communityId}
              onChange={e => setCommunityId(e.target.value)}
              placeholder="Community ID"
              required
              style={{ width: 160 }}
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Looking up…" : "Look up"}
            </button>
          </form>

          {community && (
            <div style={{ marginTop: 20, borderTop: "1px solid #e5e7eb", paddingTop: 16 }}>
              <h3 style={{ marginBottom: 12 }}>{community.community.name}</h3>
              <div style={{ color: "#4b5563", fontSize: 14, lineHeight: 2 }}>
                <div>Network: {community.community.network} (chain {community.community.chainId})</div>
                <div>Spending entries: {community.ledger.entryCount}</div>
              </div>
              <details style={{ marginTop: 12 }}>
                <summary style={{ cursor: "pointer", fontSize: 13, color: "#6b7280" }}>
                  Show contract addresses (for independent verification)
                </summary>
                <div style={{ marginTop: 8, fontSize: 12, fontFamily: "monospace", lineHeight: 2, background: "#f3f4f6", padding: 12, borderRadius: 6 }}>
                  {Object.entries(community.community.contractAddresses).map(([k, v]) => (
                    <div key={k}><strong>{k}:</strong> {v}</div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </div>

        {/* Ballot lookup */}
        {community && (
          <div className="card">
            <h2>Verify a Ballot</h2>
            <form onSubmit={fetchBallot} style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
              <input
                type="number" min="1"
                value={ballotId}
                onChange={e => setBallotId(e.target.value)}
                placeholder="Ballot ID"
                required
                style={{ width: 140 }}
              />
              <button type="submit" className="btn btn-outline" disabled={loading}>Verify</button>
            </form>

            {b && (
              <div>
                <div style={{ marginBottom: 16 }}>
                  <h3 style={{ marginBottom: 4 }}>{b.title}</h3>
                  <span className={`badge ${b.status === "Certified" ? "badge-green" : "badge-gray"}`}>{b.status}</span>
                </div>

                {b.status === "Certified" && (
                  <>
                    <div style={{ marginBottom: 16, fontSize: 14, color: "#4b5563" }}>
                      <div>{b.totalVotes} of {b.registeredUnits} units voted ({b.quorumPercent}% quorum required)</div>
                      <div style={{ marginTop: 4, fontWeight: 600, color: b.passed ? "#057a55" : "#c81e1e" }}>
                        {b.passed ? "✓ Passed" : "✗ Did not pass"}
                      </div>
                    </div>

                    {b.results?.map((r, i) => (
                      <div key={i} style={{ marginBottom: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 4 }}>
                          <span>{r.choice}</span>
                          <span>{r.votes} votes ({r.percentage}%)</span>
                        </div>
                        <div className="progress-bar">
                          <div className="progress-fill" style={{ width: `${r.percentage}%` }} />
                        </div>
                      </div>
                    ))}

                    {v && (
                      <div style={{ marginTop: 20, padding: 16, background: "#f0fdf4", borderRadius: 8, borderLeft: "3px solid #057a55" }}>
                        <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 14 }}>✓ Cryptographically verified</p>
                        <p style={{ fontSize: 13, color: "#4b5563", lineHeight: 1.6 }}>{v.explanation}</p>
                        <p style={{ fontSize: 12, fontFamily: "monospace", marginTop: 8, wordBreak: "break-all" }}>
                          Tally fingerprint: {v.tallyHash}
                        </p>
                      </div>
                    )}
                  </>
                )}

                {b.status !== "Certified" && (
                  <p style={{ color: "#6b7280", fontSize: 14 }}>Results will appear here after the vote is certified by the board.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
