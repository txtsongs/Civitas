/**
 * API client — all calls to the Civitas backend.
 * No wallet addresses, tx hashes, or blockchain vocabulary appear in this layer.
 */

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("civitas_token");
}

async function request(path, opts = {}) {
  const token = getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...opts.headers,
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────

export const auth = {
  requestLink: (communityId, email) =>
    request("/api/auth/request-link", { method: "POST", body: { communityId, email } }),

  verify: async (token) => {
    const data = await request("/api/auth/verify", { method: "POST", body: { token } });
    if (data.sessionToken) localStorage.setItem("civitas_token", data.sessionToken);
    return data;
  },

  me: () => request("/api/auth/me"),

  logout: () => {
    localStorage.removeItem("civitas_token");
    window.location.href = "/auth/login";
  },
};

// ── Admin (board) ─────────────────────────────────────────────────────────

export const admin = {
  getRoster: () => request("/api/admin/roster"),

  enrollUnit: (unitNumber, ownerName, ownerEmail) =>
    request("/api/admin/roster/enroll", { method: "POST", body: { unitNumber, ownerName, ownerEmail } }),

  recordMotion: (motion) =>
    request("/api/admin/motions", { method: "POST", body: motion }),

  updateMotionStatus: (motionId, status, evidenceHash) =>
    request(`/api/admin/motions/${motionId}/status`, {
      method: "PATCH",
      body: { status, evidenceHash },
    }),

  recordLedgerEntry: (entry) =>
    request("/api/admin/ledger/entries", { method: "POST", body: entry }),

  createBallot: (ballot) =>
    request("/api/admin/ballots", { method: "POST", body: ballot }),

  closeAndCertify: (ballotId) =>
    request(`/api/admin/ballots/${ballotId}/close-and-certify`, { method: "POST" }),
};

// ── Resident ──────────────────────────────────────────────────────────────

export const resident = {
  getCommunity: () => request("/api/resident/community"),

  getBallot: (id) => request(`/api/resident/ballots/${id}`),

  vote: (ballotId, choiceIndex) =>
    request(`/api/resident/ballots/${ballotId}/vote`, {
      method: "POST",
      body: { choiceIndex },
    }),

  verifyReceipt: (ballotId, code) =>
    request(`/api/resident/ballots/${ballotId}/verify/${code}`),

  getMotion: (id) => request(`/api/resident/motions/${id}`),

  getLedgerSummary: () => request("/api/resident/ledger/summary"),

  getLedgerEntry: (id) => request(`/api/resident/ledger/entries/${id}`),
};

// ── Public (no auth) ──────────────────────────────────────────────────────

export const pub = {
  getCommunity: (id) => request(`/api/verify/community/${id}`),
  getBallot: (communityId, ballotId) =>
    request(`/api/verify/community/${communityId}/ballot/${ballotId}`),
  getMotion: (communityId, motionId) =>
    request(`/api/verify/community/${communityId}/motion/${motionId}`),
  getLedgerEntry: (communityId, entryId) =>
    request(`/api/verify/community/${communityId}/ledger/${entryId}`),
};
