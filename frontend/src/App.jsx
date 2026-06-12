import { useState, useEffect } from 'react'
import { ethers } from 'ethers'
import {
  ELECTION_ID,
  CONTRACT_ADDRESS,
  RPC_URL,
  CHAIN_ID,
  CHAIN_ID_HEX,
  NETWORK_NAME,
  NETWORK_CURRENCY,
} from './config'
import ABI from './CivicVote.abi'

function voterHash(address) {
  return ethers.keccak256(ethers.toUtf8Bytes(address.toLowerCase()))
}

function formatDate(unixSecs) {
  return new Date(Number(unixSecs) * 1000).toLocaleDateString('en-CA', {
    year: 'numeric', month: 'long', day: 'numeric',
  })
}

function readContract() {
  const provider = new ethers.JsonRpcProvider(RPC_URL)
  return new ethers.Contract(CONTRACT_ADDRESS, ABI, provider)
}

// phase values:
//   loading      → fetching election data
//   ready        → loaded, wallet not connected
//   closed       → voting window has passed
//   connecting   → MetaMask prompt open
//   connected    → wallet connected, ready to pick candidate
//   voting       → tx submitted, waiting for confirmation
//   confirmed    → vote recorded (or already voted on previous visit)
//   error        → unrecoverable problem

export default function App() {
  const [election, setElection] = useState(null)
  const [candidates, setCandidates] = useState([])
  const [phase, setPhase] = useState('loading')
  const [selected, setSelected] = useState(null)
  const [account, setAccount] = useState(null)
  const [alreadyVoted, setAlreadyVoted] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    loadElection()
  }, [])

  async function loadElection() {
    try {
      const contract = readContract()
      const e = await contract.getElection(ELECTION_ID)

      const cands = []
      let i = 0
      while (i < 20) {
        try {
          const c = await contract.electionCandidates(ELECTION_ID, i)
          cands.push({ index: i, name: c.name, platform: c.platform })
          i++
        } catch {
          break
        }
      }

      setElection(e)
      setCandidates(cands)

      const now = Math.floor(Date.now() / 1000)
      const isActive = Number(e.status) === 1
      const inWindow = now >= Number(e.startTime) && now <= Number(e.endTime)

      setPhase(isActive && inWindow ? 'ready' : 'closed')
    } catch {
      setErrorMsg('Could not load the election. Please refresh and try again.')
      setPhase('error')
    }
  }

  async function connectToVote() {
    if (!window.ethereum) {
      setErrorMsg(
        'MetaMask is required to vote. Install it at metamask.io, then return to this page.'
      )
      setPhase('error')
      return
    }

    setPhase('connecting')
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      const network = await provider.getNetwork()

      if (network.chainId !== BigInt(CHAIN_ID)) {
        try {
          await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: CHAIN_ID_HEX }],
          })
        } catch (switchErr) {
          if (switchErr.code === 4902) {
            await window.ethereum.request({
              method: 'wallet_addEthereumChain',
              params: [{
                chainId: CHAIN_ID_HEX,
                chainName: NETWORK_NAME,
                rpcUrls: [RPC_URL],
                nativeCurrency: { name: NETWORK_CURRENCY, symbol: NETWORK_CURRENCY, decimals: 18 },
              }],
            })
          } else {
            throw switchErr
          }
        }
      }

      const accounts = await provider.send('eth_requestAccounts', [])
      const addr = accounts[0]
      setAccount(addr)

      const voted = await readContract().verifyVoteCounted(ELECTION_ID, voterHash(addr))
      setAlreadyVoted(voted)
      setPhase(voted ? 'confirmed' : 'connected')
    } catch (err) {
      if (err.code === 4001) {
        setPhase('ready')
      } else {
        setErrorMsg('Connection failed. Please try again.')
        setPhase('ready')
      }
    }
  }

  async function submitVote() {
    if (selected === null) return
    setPhase('voting')
    try {
      const provider = new ethers.BrowserProvider(window.ethereum)
      const signer = await provider.getSigner()
      const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer)
      const tx = await contract.castVote(ELECTION_ID, selected, voterHash(account))
      await tx.wait()
      setPhase('confirmed')
    } catch (err) {
      if (err.code === 4001) {
        setPhase('connected')
        return
      }
      const reason = err.reason || err.shortMessage || err.message || ''
      if (reason.toLowerCase().includes('already voted')) {
        setAlreadyVoted(true)
        setPhase('confirmed')
      } else {
        setErrorMsg('Your vote could not be submitted. Please try again.')
        setPhase('connected')
      }
    }
  }

  return (
    <div className="page">
      <header className="site-header">
        <span className="logo">Civitas</span>
        <span className="tagline">Community Governance</span>
      </header>

      <main className="card">
        {phase === 'loading' && (
          <div className="center-block">
            <div className="spinner" />
            <p className="muted">Loading election…</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="center-block">
            <div className="icon-circle error-circle">✕</div>
            <p className="error-text">{errorMsg}</p>
          </div>
        )}

        {phase === 'closed' && election && (
          <div className="center-block">
            <div className="icon-circle closed-circle">—</div>
            <h2 className="election-title">{election.title}</h2>
            <p className="muted">This voting period closed on {formatDate(election.endTime)}.</p>
          </div>
        )}

        {['ready', 'connecting', 'connected', 'voting', 'confirmed'].includes(phase) && election && (
          <>
            <div className="election-meta">
              <h1 className="election-title">{election.title}</h1>
              <p className="election-community">{election.jurisdiction}</p>
              {phase !== 'confirmed' && (
                <p className="election-deadline">
                  Voting open until {formatDate(election.endTime)}
                </p>
              )}
            </div>

            {phase === 'confirmed' && (
              <div className="confirmed-block">
                <div className="icon-circle check-circle">✓</div>
                <h2 className="confirmed-heading">
                  {alreadyVoted && phase === 'confirmed'
                    ? 'Your vote has been recorded'
                    : 'Your vote has been permanently recorded'}
                </h2>
                <p className="muted">
                  Thank you for participating in this election.
                </p>
              </div>
            )}

            {['ready', 'connecting', 'connected', 'voting'].includes(phase) && (
              <>
                <div className="candidates">
                  {candidates.map((c) => (
                    <label
                      key={c.index}
                      className={`candidate-card${selected === c.index ? ' selected' : ''}${phase !== 'connected' ? ' disabled' : ''}`}
                    >
                      <input
                        type="radio"
                        name="candidate"
                        value={c.index}
                        checked={selected === c.index}
                        disabled={phase !== 'connected'}
                        onChange={() => setSelected(c.index)}
                      />
                      <div className="candidate-info">
                        <span className="candidate-name">{c.name}</span>
                        <span className="candidate-platform">{c.platform}</span>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="action-area">
                  {phase === 'ready' && (
                    <button className="btn-primary" onClick={connectToVote}>
                      Connect to vote
                    </button>
                  )}
                  {phase === 'connecting' && (
                    <button className="btn-primary" disabled>
                      <span className="spinner-inline" /> Connecting…
                    </button>
                  )}
                  {phase === 'connected' && (
                    <>
                      {errorMsg && <p className="inline-error">{errorMsg}</p>}
                      <button
                        className="btn-primary"
                        onClick={submitVote}
                        disabled={selected === null}
                      >
                        Cast vote
                      </button>
                      <p className="connect-note">
                        You are connected and your selection will be privately verified.
                      </p>
                    </>
                  )}
                  {phase === 'voting' && (
                    <button className="btn-primary" disabled>
                      <span className="spinner-inline" /> Submitting…
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </main>

      <footer className="site-footer">
        <p>Votes are permanently and independently verifiable.</p>
      </footer>
    </div>
  )
}
