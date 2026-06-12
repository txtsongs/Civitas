import { useState } from "react";
import { auth } from "../../lib/api";

export default function Login() {
  const [email,     setEmail]     = useState("");
  const [communityId, setCommunityId] = useState("1");
  const [sent,      setSent]      = useState(false);
  const [devToken,  setDevToken]  = useState("");
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState("");

  async function handleRequest(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await auth.requestLink(Number(communityId), email);
      setSent(true);
      if (res.devToken) setDevToken(res.devToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await auth.verify(devToken);
      window.location.href = "/resident";
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div className="card" style={{ width: "100%", maxWidth: 400 }}>
        <h1 style={{ marginBottom: 8 }}>Sign in to Civitas</h1>
        <p className="text-muted mb-4">
          We&apos;ll send a sign-in link to your email — no password required.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        {!sent ? (
          <form onSubmit={handleRequest}>
            <div className="form-group">
              <label>Community ID</label>
              <input
                type="number"
                value={communityId}
                onChange={e => setCommunityId(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Email address</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={loading}>
              {loading ? "Sending…" : "Send sign-in link"}
            </button>
          </form>
        ) : (
          <div>
            <div className="alert alert-success">
              Check your email for a sign-in link.
            </div>
            {devToken && (
              <form onSubmit={handleVerify} style={{ marginTop: 16 }}>
                <p className="text-muted mb-4" style={{ fontSize: 12 }}>
                  Dev mode: token returned directly.
                </p>
                <input
                  value={devToken}
                  onChange={e => setDevToken(e.target.value)}
                  style={{ marginBottom: 8 }}
                  readOnly
                />
                <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={loading}>
                  {loading ? "Verifying…" : "Continue"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
