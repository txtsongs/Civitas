import { useState } from "react";
import Nav from "../../components/Nav";
import { admin } from "../../lib/api";

const CATEGORIES = ["Landscaping", "Insurance", "Repairs", "Utilities", "Management", "Legal", "Reserve Fund", "Other"];

export default function AdminLedger() {
  const [form, setForm] = useState({
    entryType: "Expenditure", category: "Landscaping",
    description: "", amountDollars: "", vendor: "", documentHash: "",
    periodStart: "", periodEnd: "",
  });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState("");
  const [error,   setError]   = useState("");

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true); setError(""); setSuccess("");
    try {
      const amountCents = Math.round(parseFloat(form.amountDollars) * 100);
      if (!amountCents || amountCents <= 0) throw new Error("Enter a valid dollar amount");

      const toTs = (d) => d ? Math.floor(new Date(d).getTime() / 1000) : 0;

      const result = await admin.recordLedgerEntry({
        entryType:    form.entryType,
        category:     form.category,
        description:  form.description,
        amountCents,
        vendor:       form.vendor,
        documentHash: form.documentHash,
        periodStart:  toTs(form.periodStart),
        periodEnd:    toTs(form.periodEnd),
      });

      setSuccess(`Entry #${result.entryId} permanently recorded.`);
      setForm({ entryType: "Expenditure", category: "Landscaping", description: "", amountDollars: "", vendor: "", documentHash: "", periodStart: "", periodEnd: "" });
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
          <h1>Spending Ledger</h1>
          <p>Record budget lines and expenditures. Every entry is permanently recorded — residents can verify each one.</p>
        </div>

        <div className="card">
          <h2>Add Entry</h2>
          {success && <div className="alert alert-success">{success}</div>}
          {error   && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="grid grid-2">
              <div className="form-group">
                <label>Entry type</label>
                <select value={form.entryType} onChange={e => set("entryType", e.target.value)}>
                  <option>Expenditure</option>
                  <option>Budget</option>
                </select>
              </div>
              <div className="form-group">
                <label>Category</label>
                <select value={form.category} onChange={e => set("category", e.target.value)}>
                  {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Description *</label>
              <input value={form.description} onChange={e => set("description", e.target.value)} required placeholder="e.g. Monthly lawn mowing service" />
            </div>

            <div className="grid grid-2">
              <div className="form-group">
                <label>Amount (CAD) *</label>
                <input type="number" step="0.01" min="0.01" value={form.amountDollars} onChange={e => set("amountDollars", e.target.value)} required placeholder="450.00" />
              </div>
              <div className="form-group">
                <label>Vendor / payee</label>
                <input value={form.vendor} onChange={e => set("vendor", e.target.value)} placeholder="GreenThumb Landscaping" />
              </div>
            </div>

            <div className="form-group">
              <label>Invoice / document hash (optional)</label>
              <input value={form.documentHash} onChange={e => set("documentHash", e.target.value)} placeholder="SHA-256 of invoice PDF" />
            </div>

            <div className="grid grid-2">
              <div className="form-group">
                <label>Period start (optional)</label>
                <input type="date" value={form.periodStart} onChange={e => set("periodStart", e.target.value)} />
              </div>
              <div className="form-group">
                <label>Period end (optional)</label>
                <input type="date" value={form.periodEnd} onChange={e => set("periodEnd", e.target.value)} />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Recording…" : "Permanently record entry"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
