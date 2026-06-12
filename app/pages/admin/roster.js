import { useState, useEffect } from "react";
import Nav from "../../components/Nav";
import { admin } from "../../lib/api";

export default function AdminRoster() {
  const [units,   setUnits]   = useState([]);
  const [form,    setForm]    = useState({ unitNumber: "", ownerName: "", ownerEmail: "" });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error,   setError]   = useState("");

  useEffect(() => {
    admin.getRoster()
      .then(r => setUnits(r.units || []))
      .catch(err => setError(err.message));
  }, []);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function handleEnroll(e) {
    e.preventDefault();
    setLoading(true); setError(""); setSuccess("");
    try {
      await admin.enrollUnit(parseInt(form.unitNumber, 10), form.ownerName, form.ownerEmail);
      setSuccess(`Unit ${form.unitNumber} enrolled.`);
      setForm({ unitNumber: "", ownerName: "", ownerEmail: "" });
      const r = await admin.getRoster();
      setUnits(r.units || []);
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
          <h1>Unit Roster</h1>
          <p>Enroll unit owners. Their identity is recorded on-chain; personal information stays private.</p>
        </div>

        <div className="card mb-4">
          <h2>Enroll Unit</h2>
          {success && <div className="alert alert-success">{success}</div>}
          {error   && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleEnroll}>
            <div className="grid grid-3">
              <div className="form-group">
                <label>Unit number *</label>
                <input type="number" min="1" value={form.unitNumber} onChange={e => set("unitNumber", e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Owner name *</label>
                <input value={form.ownerName} onChange={e => set("ownerName", e.target.value)} required placeholder="Jane Smith" />
              </div>
              <div className="form-group">
                <label>Owner email *</label>
                <input type="email" value={form.ownerEmail} onChange={e => set("ownerEmail", e.target.value)} required placeholder="jane@example.com" />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Enrolling…" : "Enroll unit"}
            </button>
          </form>
        </div>

        <div className="card">
          <h2>Enrolled Units ({units.length})</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Unit</th>
                <th>Owner</th>
                <th>Email</th>
                <th>On ledger</th>
                <th>Activated</th>
              </tr>
            </thead>
            <tbody>
              {units.map(u => (
                <tr key={u.unit_number}>
                  <td>{u.unit_number}</td>
                  <td>{u.owner_name}</td>
                  <td>{u.owner_email}</td>
                  <td>{u.enrolled_on_chain ? <span className="badge badge-green">✓ Recorded</span> : <span className="badge badge-gray">Pending</span>}</td>
                  <td>{u.activated ? <span className="badge badge-green">Active</span> : <span className="badge badge-yellow">Not yet</span>}</td>
                </tr>
              ))}
              {!units.length && (
                <tr><td colSpan={5} style={{ textAlign: "center", color: "#9ca3af" }}>No units enrolled yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
