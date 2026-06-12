import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { auth } from "../../lib/api";

export default function Verify() {
  const router  = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    const token = router.query.token;
    if (!token) return;

    auth.verify(token)
      .then((res) => {
        router.replace(res.role === "board" ? "/admin" : "/resident");
      })
      .catch((err) => setError(err.message));
  }, [router.query.token]);

  if (error) {
    return (
      <div style={{ padding: 40 }}>
        <div className="alert alert-error">{error}</div>
        <a href="/auth/login">Try again</a>
      </div>
    );
  }

  return (
    <div style={{ padding: 40, textAlign: "center" }}>
      <p>Signing you in…</p>
    </div>
  );
}
