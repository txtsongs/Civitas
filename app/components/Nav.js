import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { auth } from "../lib/api";

export default function Nav() {
  const router   = useRouter();
  const [user, setUser] = useState(null);

  useEffect(() => {
    auth.me().then(setUser).catch(() => {});
  }, []);

  const isAdmin    = user?.role === "board";
  const isResident = user?.role === "resident";

  const active = (path) =>
    router.pathname.startsWith(path) ? "active" : "";

  return (
    <nav className="nav">
      <Link href="/" className="nav-brand">Civitas</Link>
      <div className="nav-links">
        {isAdmin && (
          <>
            <Link href="/admin"         className={active("/admin/index") || (router.pathname === "/admin" ? "active" : "")}>Dashboard</Link>
            <Link href="/admin/roster"  className={active("/admin/roster")}>Roster</Link>
            <Link href="/admin/motions" className={active("/admin/motions")}>Motions</Link>
            <Link href="/admin/ledger"  className={active("/admin/ledger")}>Spending</Link>
            <Link href="/admin/ballots" className={active("/admin/ballots")}>Ballots</Link>
          </>
        )}
        {isResident && (
          <>
            <Link href="/resident"         className={active("/resident/index") || (router.pathname === "/resident" ? "active" : "")}>Home</Link>
            <Link href="/resident/vote"    className={active("/resident/vote")}>Vote</Link>
            <Link href="/resident/records" className={active("/resident/records")}>Records</Link>
          </>
        )}
      </div>
      {user ? (
        <span className="nav-user flex gap-2 items-center">
          Unit {user.unitNumber} — {user.name}
          <button className="btn btn-outline btn-sm" onClick={auth.logout}>Sign out</button>
        </span>
      ) : (
        <Link href="/auth/login" className="btn btn-primary btn-sm">Sign in</Link>
      )}
    </nav>
  );
}
