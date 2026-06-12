import { useState } from "react";
import Nav from "../../components/Nav";
import { resident } from "../../lib/api";

export default function Vote() {
  const [ballotId,   setBallotId]   = useState("");
  const [ballot,     setBallot]     = useState(null);
  const [selected,   setSelected]   = useState(null);
  const [loading,    setLoading]    = useState(false);
  const [fetching,   setFetching]   = useState(false);
  const [verCode,    setVerCode]    = useState("");
  const [verCodeInput, setVerCodeInput] = useState("");
  const [verResult,  setVerResult]  = useState(null);
  const [error,      setError]      = useState("");

  async function fetchBallot(e) {
    e.preventDefault();
    setFetching(true); setError(""); setBallot(null); setSelected(null); setVerCode("");
    try {
      const data = await resident.getBallot(parseInt(ballotId, 10));
      setBallot(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setFetching(false);
    }
  }

  async function handleVote(e) {
    e.preventDefault();
    if (selected === null) return;
    setLoading(true); setError("");
    try {
      const result = await resident.vote(ballot.ballot.id, selected);
      setVerCode(result.verificationCode);
      setBallot(b => ({ ...b, alreadyVoted: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setLoading(true); setVerResult(null);
    try {
      const r = await resident.verifyReceipt(ballot.ballot.id, verCodeInput);
      setVerResult(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const b = ballot?.ballot;
  const isActive = b?.status === "Active";

  function formatDate(ts) {
    return new Date(ts * 1000).toLocaleDateString("en-CA", { dateStyle: "medium" });
  }

  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>Ballots</h1>
          <p>Your vote is sealed until the voting period closes — no one can see a running tally.</p>
        </div>

        <div className="card mb-4">
          <h2>Load Ballot</h2>
          <form onSubmit={fetchBallot} className="flex gap-4 items-center">
            <input
              type="number" min="1"
              value={ballotId}
              onChange={e => setBallotId(e.target.value)}
              placeholder="Ballot ID"
              required
              style={{ width: 140 }}
            />
            <button type="submit" className="btn btn-primary" disabled={fetching}>
              {fetching ? "Loading…" : "Load"}
            </button>
          </form>
          {error && <div className="alert alert-error mt-4">{error}</div>}
        </div>

        {b && (
          <div className="card">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 style={{ marginBottom: 4 }}>{b.title}</h2>
                <span className={`badge ${b.status === "Active" ? "badge-green" : b.status === "Certified" ? "badge-blue" : "badge-gray"}`}>
                  {b.status}
                </span>
              </div>
              <div className="text-muted" style={{ textAlign: "right", fontSize: 13 }}>
                <div>Closes {formatDate(b.endTime)}</div>
                <div>{b.totalVotes} of {b.registeredUnits} units voted</div>
              </div>
            </div>

            {b.description && <p className="mb-4">{b.description}</p>}

            {/* Certified results */}
            {b.status === "Certified" && b.results && (
              <div>
                <h3 style={{ marginBottom: 12 }}>
                  Results — {b.results.passed ? <span style={{ color: "var(--success)" }}>Passed ✓</span> : <span style={{ color: "var(--danger)" }}>Did not pass ✗</span>}
                </h3>
                {b.choices.map((choice, i) => (
                  <div key={i} style={{ marginBottom: 12 }}>
                    <div className="flex justify-between mb-4" style={{ fontSize: 14 }}>
                      <span>{choice}</span>
                      <span>{b.results.choiceCounts?.[i] ?? 0} votes ({b.totalVotes > 0 ? Math.round(((b.results.choiceCounts?.[i] ?? 0) / b.totalVotes) * 100) : 0}%)</span>
                    </div>
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${b.totalVotes > 0 ? ((b.results.choiceCounts?.[i] ?? 0) / b.totalVotes) * 100 : 0}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Active voting */}
            {isActive && !ballot.alreadyVoted && !verCode && (
              <form onSubmit={handleVote}>
                <h3 style={{ marginBottom: 12 }}>Cast your vote</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
                  {b.choices.map((choice, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`choice-btn${selected === i ? " selected" : ""}`}
                      onClick={() => setSelected(i)}
                    >
                      <span style={{
                        width: 20, height: 20, border: `2px solid ${selected === i ? "var(--brand)" : "var(--neutral-400)"}`,
                        borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                      }}>
                        {selected === i && <span style={{ width: 10, height: 10, background: "var(--brand)", borderRadius: "50%" }} />}
                      </span>
                      {choice}
                    </button>
                  ))}
                </div>
                <button type="submit" className="btn btn-primary" disabled={selected === null || loading}>
                  {loading ? "Recording…" : "Confirm vote"}
                </button>
              </form>
            )}

            {/* Already voted — show verification code */}
            {(ballot.alreadyVoted || verCode) && (
              <div className="alert alert-success">
                <strong>Your vote is permanently recorded and cannot be altered.</strong>
                {verCode && (
                  <p style={{ marginTop: 8 }}>
                    Verification code: <strong style={{ letterSpacing: 1 }}>{verCode}</strong>
                    <span className="text-muted" style={{ display: "block", marginTop: 4 }}>
                      Save this code to verify your vote was counted.
                    </span>
                  </p>
                )}
              </div>
            )}

            {/* Verify receipt */}
            {b.status === "Certified" && (
              <div style={{ marginTop: 24, borderTop: "1px solid var(--neutral-200)", paddingTop: 20 }}>
                <h3 style={{ marginBottom: 8 }}>How do I know my vote was counted?</h3>
                <p className="text-muted mb-4">Enter your verification code to confirm it appears in the permanent record.</p>
                <form onSubmit={handleVerify} className="flex gap-4 items-center">
                  <input
                    value={verCodeInput}
                    onChange={e => setVerCodeInput(e.target.value)}
                    placeholder="Your verification code"
                    style={{ width: 180 }}
                    required
                  />
                  <button type="submit" className="btn btn-outline" disabled={loading}>Verify</button>
                </form>
                {verResult && (
                  <div className={`alert ${verResult.verified ? "alert-success" : "alert-error"} mt-4`}>
                    {verResult.message}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
