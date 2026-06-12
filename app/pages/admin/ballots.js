import { useState } from "react";
import Nav from "../../components/Nav";
import { admin } from "../../lib/api";

const BALLOT_TYPES = ["BoardElection", "BudgetApproval", "RuleChange", "General"];
const BALLOT_TYPE_LABELS = {
  BoardElection:  "Board Election",
  BudgetApproval: "Budget Approval",
  RuleChange:     "Rule Change",
  General:        "General Vote",
};

export default function AdminBallots() {
  const [form, setForm] = useState({
    title: "", description: "", ballotType: "General",
    choices: ["Approve", "Reject"],
    startTime: "", endTime: "",
    quorumPercent: "30", passThreshold: "50",
  });
  const [certBallotId, setCertBallotId] = useState("");
  const [loading,  setLoading]  = useState(false);
  const [certLoading, setCertLoading] = useState(false);
  const [success,  setSuccess]  = useState("");
  const [error,    setError]    = useState("");
  const [certResult, setCertResult] = useState(null);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  function updateChoice(i, v) {
    const c = [...form.choices];
    c[i] = v;
    set("choices", c);
  }

  function addChoice()    { set("choices", [...form.choices, ""]); }
  function removeChoice(i) {
    if (form.choices.length <= 2) return;
    set("choices", form.choices.filter((_, j) => j !== i));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setLoading(true); setError(""); setSuccess("");
    try {
      const toTs = (d) => Math.floor(new Date(d).getTime() / 1000);
      const result = await admin.createBallot({
        ...form,
        startTime:     toTs(form.startTime),
        endTime:       toTs(form.endTime),
        quorumPercent: parseInt(form.quorumPercent, 10),
        passThreshold: parseInt(form.passThreshold, 10),
        choices:       form.choices.filter(c => c.trim()),
      });
      setSuccess(`Ballot #${result.ballotId} created and opened for voting.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCertify(e) {
    e.preventDefault();
    setCertLoading(true); setError(""); setCertResult(null);
    try {
      const result = await admin.closeAndCertify(parseInt(certBallotId, 10));
      setCertResult(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setCertLoading(false);
    }
  }

  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>Ballots</h1>
          <p>Create votes and certify results. Choices are sealed until certification — residents cannot see a running tally.</p>
        </div>

        <div className="card mb-4">
          <h2>Create Ballot</h2>
          {success && <div className="alert alert-success">{success}</div>}
          {error   && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleCreate}>
            <div className="grid grid-2">
              <div className="form-group">
                <label>Title *</label>
                <input value={form.title} onChange={e => set("title", e.target.value)} required placeholder="2026 Annual Budget Ratification" />
              </div>
              <div className="form-group">
                <label>Type</label>
                <select value={form.ballotType} onChange={e => set("ballotType", e.target.value)}>
                  {BALLOT_TYPES.map(t => <option key={t} value={t}>{BALLOT_TYPE_LABELS[t]}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea rows={2} value={form.description} onChange={e => set("description", e.target.value)} placeholder="Brief description shown to residents when they vote" />
            </div>

            <div className="form-group">
              <label>Choices *</label>
              {form.choices.map((c, i) => (
                <div key={i} className="flex gap-2 items-center" style={{ marginBottom: 6 }}>
                  <input
                    value={c}
                    onChange={e => updateChoice(i, e.target.value)}
                    placeholder={`Choice ${i + 1}`}
                    required
                    style={{ flex: 1 }}
                  />
                  {form.choices.length > 2 && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => removeChoice(i)}>✕</button>
                  )}
                </div>
              ))}
              <button type="button" className="btn btn-outline btn-sm mt-4" onClick={addChoice}>+ Add choice</button>
            </div>

            <div className="grid grid-2">
              <div className="form-group">
                <label>Voting opens *</label>
                <input type="datetime-local" value={form.startTime} onChange={e => set("startTime", e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Voting closes *</label>
                <input type="datetime-local" value={form.endTime} onChange={e => set("endTime", e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Quorum required (%)</label>
                <input type="number" min="0" max="100" value={form.quorumPercent} onChange={e => set("quorumPercent", e.target.value)} />
                <span className="text-muted">0 = no quorum required</span>
              </div>
              <div className="form-group">
                <label>Pass threshold (%)</label>
                <input type="number" min="1" max="100" value={form.passThreshold} onChange={e => set("passThreshold", e.target.value)} />
                <span className="text-muted">50 = simple majority, 67 = supermajority</span>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Creating…" : "Create and open ballot"}
            </button>
          </form>
        </div>

        <div className="card">
          <h2>Close &amp; Certify Results</h2>
          <p className="text-muted mb-4">After the voting window closes, enter the ballot ID to compute the tally and certify results.</p>

          <form onSubmit={handleCertify}>
            <div className="flex gap-4 items-center">
              <input
                type="number"
                min="1"
                value={certBallotId}
                onChange={e => setCertBallotId(e.target.value)}
                placeholder="Ballot ID"
                required
                style={{ width: 140 }}
              />
              <button type="submit" className="btn btn-primary" disabled={certLoading}>
                {certLoading ? "Certifying…" : "Close &amp; certify"}
              </button>
            </div>
          </form>

          {certResult && (
            <div className="alert alert-success mt-4">
              <strong>Ballot certified.</strong>{" "}
              Result: <strong>{certResult.passed ? "Passed ✓" : "Did not pass ✗"}</strong>.
              Tally: {certResult.counts?.join(", ")}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
