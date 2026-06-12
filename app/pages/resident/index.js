import { useEffect, useState } from "react";
import Link from "next/link";
import Nav from "../../components/Nav";
import { resident } from "../../lib/api";

export default function ResidentHome() {
  const [summary, setSummary] = useState(null);
  const [community, setCommunity] = useState(null);

  useEffect(() => {
    resident.getCommunity().then(r => setCommunity(r.community)).catch(() => {});
    resident.getLedgerSummary().then(r => setSummary(r.summary)).catch(() => {});
  }, []);

  function formatDollars(cents) {
    return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" })
      .format((cents || 0) / 100);
  }

  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>{community?.name ?? "Your HOA"}</h1>
          <p>All records below are permanently stored and cannot be altered.</p>
        </div>

        {summary && (
          <div className="grid grid-3 mb-4">
            <div className="card">
              <p className="text-muted">Total records</p>
              <h2 style={{ margin: "8px 0 0" }}>{summary.entryCount}</h2>
            </div>
            <div className="card">
              <p className="text-muted">Budgeted (year)</p>
              <h2 style={{ margin: "8px 0 0" }}>{formatDollars(summary.totalBudgetedCents)}</h2>
            </div>
            <div className="card">
              <p className="text-muted">Spent (year)</p>
              <h2 style={{ margin: "8px 0 0" }}>{formatDollars(summary.totalSpentCents)}</h2>
            </div>
          </div>
        )}

        <div className="grid grid-2">
          <Link href="/resident/vote" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Active Ballots</h3>
              <p className="text-muted mt-4">Cast your vote on open community ballots. Your ballot is sealed until results are certified.</p>
            </div>
          </Link>
          <Link href="/resident/records" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Community Records</h3>
              <p className="text-muted mt-4">Browse board commitments and the spending ledger. Every entry carries a verification checkmark.</p>
            </div>
          </Link>
        </div>
      </div>
    </>
  );
}
