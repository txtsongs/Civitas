import { useState } from "react";
import Nav from "../../components/Nav";
import { admin } from "../../lib/api";

const STATUS_LABELS = {
  Proposed:   { label: "Proposed",    cls: "badge-blue" },
  Adopted:    { label: "Adopted",     cls: "badge-green" },
  InProgress: { label: "In Progress", cls: "badge-yellow" },
  Fulfilled:  { label: "Fulfilled",   cls: "badge-green" },
  Failed:     { label: "Failed",      cls: "badge-red" },
};

const CATEGORIES = ["Infrastructure", "Finance", "Rules", "Safety", "Community", "General"];

export default function AdminMotions() {
  const [motions, setMotions] = useState([]);
  const [form, setForm]       = useState({
    title: "", motionText: "", category: "General", mover: "", deadline: "", evidenceHash: "",
  });
  const [loading,  setLoading]  = useState(false);
  const [success,  setSuccess]  = useState("");
  const [error,    setError]    = useState("");

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true); setError(""); setSuccess("");
    try {
      const deadlineTs = form.deadline ? Math.floor(new Date(form.deadline).getTime() / 1000) : 0;
      const result = await admin.recordMotion({
        ...form,
        deadline: deadlineTs,
      });
      setSuccess(`Motion #${result.motionId} recorded permanently.`);
      setForm({ title: "", motionText: "", category: "General", mover: "", deadline: "", evidenceHash: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>Board Motions</h1>
          <p>Record commitments your board has adopted. Each entry is permanently recorded and cannot be altered.</p>
        </div>

        <div className="card mb-4">
          <h2>Record a Motion</h2>
          {success && <div className="alert alert-success">{success}</div>}
          {error   && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="grid grid-2">
              <div className="form-group">
                <label>Title *</label>
                <input value={form.title} onChange={e => set("title", e.target.value)} required placeholder="e.g. Repave visitor parking lot" />
              </div>
              <div className="form-group">
                <label>Category</label>
                <select value={form.category} onChange={e => set("category", e.target.value)}>
                  {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Commitment text *</label>
              <textarea
                rows={3}
                value={form.motionText}
                onChange={e => set("motionText", e.target.value)}
                required
                placeholder="Verbatim wording of what the board committed to do…"
              />
            </div>

            <div className="grid grid-2">
              <div className="form-group">
                <label>Moved by</label>
                <input value={form.mover} onChange={e => set("mover", e.target.value)} placeholder="Board member name" />
              </div>
              <div className="form-group">
                <label>Deadline (optional)</label>
                <input type="date" value={form.deadline} onChange={e => set("deadline", e.target.value)} />
              </div>
            </div>

            <div className="form-group">
              <label>Supporting document hash (optional)</label>
              <input value={form.evidenceHash} onChange={e => set("evidenceHash", e.target.value)} placeholder="SHA-256 of minutes PDF or IPFS CID" />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Recording…" : "Permanently record motion"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
