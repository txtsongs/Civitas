import { useEffect, useState } from "react";
import Link from "next/link";
import Nav from "../../components/Nav";

export default function AdminDashboard() {
  return (
    <>
      <Nav />
      <div className="container page">
        <div className="page-header">
          <h1>Board Dashboard</h1>
          <p>Manage your community&apos;s records, commitments, and ballots.</p>
        </div>

        <div className="grid grid-3">
          <Link href="/admin/roster" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Unit Roster</h3>
              <p className="text-muted mt-4">Enroll units and manage owner credentials.</p>
            </div>
          </Link>

          <Link href="/admin/motions" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Board Motions</h3>
              <p className="text-muted mt-4">Record commitments and track their status.</p>
            </div>
          </Link>

          <Link href="/admin/ledger" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Spending Ledger</h3>
              <p className="text-muted mt-4">Log budget lines and expenditures with invoice records.</p>
            </div>
          </Link>

          <Link href="/admin/ballots" style={{ textDecoration: "none" }}>
            <div className="card" style={{ cursor: "pointer" }}>
              <h3>Ballots</h3>
              <p className="text-muted mt-4">Create votes, manage ballot lifecycle, certify results.</p>
            </div>
          </Link>
        </div>
      </div>
    </>
  );
}
