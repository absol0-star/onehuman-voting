
import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './App.css'

function App() {
  const [activeTab, setActiveTab] = useState('Overview')

  // Authentication
  const [authUser, setAuthUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [authMode, setAuthMode] = useState('signin')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authError, setAuthError] = useState('')

  // Polls and voting
  const [polls, setPolls] = useState([])
  const [selectedVotes, setSelectedVotes] = useState({})
  const [submittedPolls, setSubmittedPolls] = useState([])
  const [votingPolls, setVotingPolls] = useState([])
  const [voteMessages, setVoteMessages] = useState({})
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Restore the existing Supabase session.
  useEffect(() => {
    let cancelled = false

    async function restoreSession() {
      const { data, error } = await supabase.auth.getSession()

      if (cancelled) return

      if (error) setAuthError(error.message)

      setAuthUser(data?.session?.user ?? null)
      setAuthReady(true)
    }

    restoreSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(session?.user ?? null)
    })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  // Sign up or sign in.
  async function handleAuthSubmit(event) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError('')
    setAuthMessage('')

    try {
      if (authMode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
        })

        if (error) throw error

        if (data.session) {
          setAuthMessage('Your account has been created successfully.')
        } else {
          setAuthMessage(
            'Account created. Please check your email for the confirmation link before signing in.'
          )
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        })

        if (error) throw error

        setAuthMessage('You are signed in.')
      }
    } catch (error) {
      setAuthError(error.message || 'Authentication failed. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  // Sign out.
  async function handleSignOut() {
    setAuthBusy(true)
    setAuthError('')

    const { error } = await supabase.auth.signOut()

    if (error) setAuthError(error.message)

    setAuthBusy(false)
  }

  // Load published polls from Supabase.
  useEffect(() => {
    let cancelled = false

    async function loadPolls() {
      setIsLoading(true)
      setLoadError('')

      const { data, error } = await supabase
        .from('polls')
        .select(`
          id,
          title,
          description,
          status,
          poll_options (
            id,
            label,
            position
          )
        `)
        .in('status', ['open', 'closed'])
        .order('created_at', { ascending: false })

      if (cancelled) return

      if (error) {
        setLoadError(error.message)
        setPolls([])
      } else {
        const formattedPolls = (data || []).map((poll) => ({
          ...poll,
          category: 'COMMUNITY POLL',
          options: (poll.poll_options || []).sort(
            (a, b) => a.position - b.position
          ),
        }))

        setPolls(formattedPolls)
      }

      setIsLoading(false)
    }

    loadPolls()

    return () => {
      cancelled = true
    }
  }, [])

  // Submit a vote through the protected Edge Function.
  async function handleVote(pollId) {
    const optionId = selectedVotes[pollId]

    if (!optionId) return
    if (submittedPolls.includes(pollId)) return
    if (votingPolls.includes(pollId)) return

    const poll = polls.find((item) => item.id === pollId)

    if (!poll || poll.status !== 'open') return

    setVotingPolls((previous) => [...previous, pollId])

    setVoteMessages((previous) => ({
      ...previous,
      [pollId]: null,
    }))

    try {
      const { data, error } = await supabase.functions.invoke(
        'cast-vote',
        {
          body: {
            poll_id: pollId,
            option_id: optionId,
          },
        }
      )

      if (error) {
        let message = error.message || 'Your vote could not be submitted.'

        if (error.context && typeof error.context.json === 'function') {
          try {
            const serverResponse = await error.context.json()
            if (serverResponse?.error) message = serverResponse.error
          } catch {
            // Preserve the original error message.
          }
        }

        throw new Error(message)
      }

      if (!data?.accepted) {
        throw new Error('The server did not confirm your vote.')
      }

      setSubmittedPolls((previous) => [...previous, pollId])

      setVoteMessages((previous) => ({
        ...previous,
        [pollId]: {
          type: 'success',
          message: 'Your vote has been recorded securely.',
        },
      }))
    } catch (error) {
      setVoteMessages((previous) => ({
        ...previous,
        [pollId]: {
          type: 'error',
          message: error.message || 'Something went wrong. Please try again.',
        },
      }))
    } finally {
      setVotingPolls((previous) =>
        previous.filter((id) => id !== pollId)
      )
    }
  }

  // Dashboard values are derived from actual available data.
  const openPolls = polls.filter((poll) => poll.status === 'open')
  const closedPolls = polls.filter((poll) => poll.status === 'closed')
  const displayName = authUser?.email?.split('@')[0] || 'Member'
  const firstName = displayName
    .split(/[._-]/)[0]
    .replace(/^./, (letter) => letter.toUpperCase())

  const currentHour = new Date().getHours()
  const greeting =
    currentHour < 12
      ? 'Good morning'
      : currentHour < 18
        ? 'Good afternoon'
        : 'Good evening'

  const navigationItems = [
    { name: 'Overview', icon: '⌂' },
    { name: 'Explore polls', icon: '◉' },
    { name: 'My participation', icon: '▤' },
  ]

  function navigateTo(tab) {
    setActiveTab(tab)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Authentication loading screen.
  if (!authReady) {
    return (
      <div className="auth-loading">
        <div className="loading-brand-mark">1</div>
        <div className="loading-brand-name">OneHuman</div>
        <p>Preparing your workspace...</p>
      </div>
    )
  }

  // Sign in and registration.
  if (!authUser) {
    return (
      <div className="auth-page">
        <div className="auth-background-glow" />

        <div className="auth-container">
          <div className="auth-brand">
            <div className="brand-mark">1</div>
            <div className="auth-brand-copy">
              <strong>OneHuman</strong>
              <span>ONE HUMAN. ONE VOICE.</span>
            </div>
          </div>

          <div className="auth-card">
            <div className="eyebrow">YOUR VOICE MATTERS</div>

            <h1>
              {authMode === 'signup'
                ? 'Join the community.'
                : 'Welcome back.'}
            </h1>

            <p className="auth-description">
              {authMode === 'signup'
                ? 'Create your OneHuman account and take part in community decisions.'
                : 'Sign in to continue to your OneHuman command center.'}
            </p>

            <form className="auth-form" onSubmit={handleAuthSubmit}>
              <div className="form-field">
                <label htmlFor="auth-email">Email address</label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={authEmail}
                  onChange={(event) => setAuthEmail(event.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    authMode === 'signup'
                      ? 'new-password'
                      : 'current-password'
                  }
                  placeholder="Enter your password"
                  value={authPassword}
                  onChange={(event) => setAuthPassword(event.target.value)}
                  minLength={6}
                  required
                />
              </div>

              {authError && <div className="auth-error">{authError}</div>}
              {authMessage && <div className="auth-message">{authMessage}</div>}

              <button
                className="auth-submit"
                type="submit"
                disabled={authBusy}
              >
                {authBusy
                  ? 'Please wait...'
                  : authMode === 'signup'
                    ? 'Create your account'
                    : 'Sign in to OneHuman'}
                <span>→</span>
              </button>
            </form>

            <div className="auth-switch">
              {authMode === 'signup'
                ? 'Already have an account?'
                : "Don't have an account?"}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(
                    authMode === 'signup' ? 'signin' : 'signup'
                  )
                  setAuthError('')
                  setAuthMessage('')
                }}
              >
                {authMode === 'signup' ? 'Sign in' : 'Create account'}
              </button>
            </div>

            <div className="auth-security-note">
              <span>◇</span>
              Your account is securely managed by Supabase. ME Pass
              verification is a separate integration and is not connected yet.
            </div>
          </div>

          <div className="auth-footer">
            OneHuman <span>·</span> A better way to participate.
          </div>
        </div>
      </div>
    )
  }

  // Main application.
  return (
    <div className="app-shell">
      {/* Desktop sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">1</div>
          <div className="brand-copy">
            <strong>OneHuman</strong>
            <span>COMMAND CENTER</span>
          </div>
        </div>

        <div className="sidebar-section-label">MAIN MENU</div>

        <nav className="navigation">
          {navigationItems.map((item) => (
            <button
              key={item.name}
              className={`nav-item ${
                activeTab === item.name ? 'active' : ''
              }`}
              onClick={() => navigateTo(item.name)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.name}</span>
              {activeTab === item.name && (
                <span className="nav-active-indicator" />
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-privacy-card">
            <div className="privacy-icon">◇</div>
            <strong>Privacy by design</strong>
            <p>
              Your identity and your ballot are kept separate by design.
            </p>
          </div>

          <div className="sidebar-account">
            <div className="account-avatar">
              {firstName.charAt(0).toUpperCase()}
            </div>
            <div className="sidebar-account-info">
              <strong>{firstName}</strong>
              <span>Community member</span>
            </div>
            <button
              className="sidebar-signout"
              onClick={handleSignOut}
              disabled={authBusy}
              aria-label="Sign out"
              title="Sign out"
            >
              ↗
            </button>
          </div>
        </div>
      </aside>

      {/* Main workspace */}
      <main className="main-content">
        <header className="topbar">
          <div className="topbar-heading">
            <span className="topbar-overline">ONEHUMAN WORKSPACE</span>
            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{activeTab}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <div className="connection-indicator">
              <span className="connection-dot" />
              Connected
            </div>
            <div className="topbar-user">
              <div className="account-avatar">
                {firstName.charAt(0).toUpperCase()}
              </div>
              <span>{firstName}</span>
            </div>
            <button
              className="mobile-signout"
              onClick={handleSignOut}
              disabled={authBusy}
            >
              Sign out
            </button>
          </div>
        </header>

        {activeTab === 'Overview' && (
          <>
            {/* Command center welcome */}
            <section className="command-hero">
              <div className="hero-orb hero-orb-one" />
              <div className="hero-orb hero-orb-two" />

              <div className="hero-content">
                <div className="hero-eyebrow">
                  <span className="hero-eyebrow-line" />
                  YOUR COMMUNITY. YOUR VOICE.
                </div>

                <h1>
                  {greeting}, {firstName}.
                  <br />
                  <span>Your voice moves us forward.</span>
                </h1>

                <p>
                  Welcome to your OneHuman command center. Discover what
                  matters, participate in decisions, and make your voice count.
                </p>

                <button
                  className="hero-action"
                  onClick={() => navigateTo('Explore polls')}
                >
                  Explore community polls <span>→</span>
                </button>
              </div>

              <div className="hero-emblem">
                <div className="hero-emblem-ring hero-ring-one" />
                <div className="hero-emblem-ring hero-ring-two" />
                <div className="hero-emblem-core">1</div>
                <span>ONE HUMAN</span>
                <span>ONE VOICE</span>
              </div>

              <div className="hero-bottom-label">
                PARTICIPATION STARTS WITH YOU
              </div>
            </section>

            {/* Statistics */}
            <section className="dashboard-section">
              <div className="section-title-row">
                <div>
                  <div className="section-kicker">AT A GLANCE</div>
                  <h2>Your overview</h2>
                  <p>A snapshot of your current OneHuman workspace.</p>
                </div>
                <span className="section-date-label">WORKSPACE SUMMARY</span>
              </div>

              <div className="stats-grid">
                <article className="stat-card stat-card-featured">
                  <div className="stat-card-top">
                    <span className="stat-icon stat-icon-blue">◉</span>
                    <span className="stat-trend">LIVE DATA</span>
                  </div>
                  <span className="stat-label">Available polls</span>
                  <strong className="stat-value">
                    {isLoading ? '—' : polls.length}
                  </strong>
                  <span className="stat-detail">
                    Published polls in the database
                  </span>
                </article>

                <article className="stat-card">
                  <div className="stat-card-top">
                    <span className="stat-icon stat-icon-violet">◷</span>
                    <span className="stat-neutral">OPEN NOW</span>
                  </div>
                  <span className="stat-label">Open for participation</span>
                  <strong className="stat-value">
                    {isLoading ? '—' : openPolls.length}
                  </strong>
                  <span className="stat-detail">
                    Polls currently marked open
                  </span>
                </article>

                <article className="stat-card">
                  <div className="stat-card-top">
                    <span className="stat-icon stat-icon-green">✓</span>
                    <span className="stat-neutral">YOUR ACCOUNT</span>
                  </div>
                  <span className="stat-label">Votes this session</span>
                  <strong className="stat-value">
                    {submittedPolls.length}
                  </strong>
                  <span className="stat-detail">
                    Confirmed in this browser session
                  </span>
                </article>
              </div>
            </section>

            {/* Main dashboard columns */}
            <section className="dashboard-columns">
              <div className="dashboard-main-column">
                <div className="section-title-row section-title-compact">
                  <div>
                    <div className="section-kicker">TAKE PART</div>
                    <h2>Explore your community</h2>
                  </div>
                  <button
                    className="text-link"
                    onClick={() => navigateTo('Explore polls')}
                  >
                    View all polls <span>→</span>
                  </button>
                </div>

                {isLoading && (
                  <div className="empty-state">
                    <div className="empty-state-icon">◌</div>
                    <h3>Loading your community</h3>
                    <p>Fetching published polls from OneHuman.</p>
                  </div>
                )}

                {loadError && (
                  <div className="empty-state error-empty-state">
                    <h3>Unable to load polls</h3>
                    <p>{loadError}</p>
                    <button
                      className="secondary-button"
                      onClick={() => window.location.reload()}
                    >
                      Try again
                    </button>
                  </div>
                )}

                {!isLoading && !loadError && openPolls.length === 0 && (
                  <div className="empty-state">
                    <div className="empty-state-icon">◉</div>
                    <h3>No open polls right now</h3>
                    <p>
                      New community decisions will appear here when they
                      become available.
                    </p>
                  </div>
                )}

                {!isLoading && !loadError && openPolls.length > 0 && (
                  <div className="featured-poll-list">
                    {openPolls.slice(0, 2).map((poll) => (
                      <article className="featured-poll-card" key={poll.id}>
                        <div className="featured-poll-top">
                          <span className="category-tag">
                            {poll.category}
                          </span>
                          <span className="open-status">
                            <span /> OPEN
                          </span>
                        </div>
                        <h3>{poll.title}</h3>
                        <p>
                          {poll.description ||
                            'Your participation can help shape this decision.'}
                        </p>
                        <div className="featured-poll-bottom">
                          <span>
                            {poll.options.length} available options
                          </span>
                          <button
                            onClick={() => navigateTo('Explore polls')}
                          >
                            Participate <span>→</span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Verification and activity */}
              <aside className="dashboard-side-column">
                <article className="verification-card">
                  <div className="verification-card-heading">
                    <span className="verification-icon">◇</span>
                    <span className="verification-label">IDENTITY STATUS</span>
                  </div>

                  <h3>Human verification</h3>
                  <div className="verification-status">
                    <span className="verification-status-dot" />
                    Not connected
                  </div>
                  <p>
                    Connect ME Pass when the official integration becomes
                    available to establish verified participation.
                  </p>

                  <div className="verification-divider" />

                  <div className="verification-footnote">
                    <span>i</span>
                    No verification is currently being claimed.
                  </div>
                </article>

                <article className="activity-card">
                  <div className="activity-heading">
                    <div>
                      <div className="section-kicker">YOUR JOURNEY</div>
                      <h3>Recent activity</h3>
                    </div>
                    <span className="activity-heading-icon">↗</span>
                  </div>

                  {submittedPolls.length > 0 ? (
                    <div className="activity-entry">
                      <span className="activity-entry-icon">✓</span>
                      <div>
                        <strong>Vote confirmed</strong>
                        <p>
                          {submittedPolls.length} vote(s) confirmed in this
                          session.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="activity-empty">
                      <span className="activity-empty-icon">◷</span>
                      <strong>Your journey starts here</strong>
                      <p>
                        Your server-confirmed participation in this session
                        will appear here.
                      </p>
                    </div>
                  )}

                  <button
                    className="activity-link"
                    onClick={() => navigateTo('My participation')}
                  >
                    View participation <span>→</span>
                  </button>
                </article>
              </aside>
            </section>
          </>
        )}

        {/* Explore polls */}
        {activeTab === 'Explore polls' && (
          <section className="content-page">
            <div className="page-heading">
              <div className="section-kicker">YOUR VOICE MATTERS</div>
              <h1>Explore polls</h1>
              <p>
                Discover community decisions and choose where you want to
                participate.
              </p>
            </div>

            <div className="section-title-row">
              <div>
                <h2>Community polls</h2>
                <p>
                  {isLoading
                    ? 'Loading published polls...'
                    : `${openPolls.length} open · ${closedPolls.length} closed`}
                </p>
              </div>
            </div>

            {isLoading && (
              <div className="empty-state">
                <h3>Loading polls...</h3>
                <p>Connecting to the OneHuman database.</p>
              </div>
            )}

            {loadError && (
              <div className="empty-state error-empty-state">
                <h3>Unable to load polls</h3>
                <p>{loadError}</p>
                <button
                  className="secondary-button"
                  onClick={() => window.location.reload()}
                >
                  Try again
                </button>
              </div>
            )}

            {!isLoading && !loadError && polls.length === 0 && (
              <div className="empty-state">
                <h3>No published polls yet</h3>
                <p>New open polls will appear here when available.</p>
              </div>
            )}

            {!isLoading && !loadError && polls.length > 0 && (
              <div className="poll-list">
                {polls.map((poll) => {
                  const submitted = submittedPolls.includes(poll.id)
                  const isVoting = votingPolls.includes(poll.id)
                  const isOpen = poll.status === 'open'
                  const voteMessage = voteMessages[poll.id]

                  return (
                    <article className="poll-card" key={poll.id}>
                      <div className="poll-meta">
                        <span className="category-tag">
                          {poll.category}
                        </span>
                        <span
                          className={`open-status ${
                            isOpen ? '' : 'closed'
                          }`}
                        >
                          <span /> {isOpen ? 'Open' : 'Closed'}
                        </span>
                      </div>

                      <h3>{poll.title}</h3>
                      <p className="poll-description">
                        {poll.description}
                      </p>

                      <div className="option-list">
                        {poll.options.map((option) => (
                          <label
                            className={`option ${
                              selectedVotes[poll.id] === option.id
                                ? 'selected'
                                : ''
                            }`}
                            key={option.id}
                          >
                            <input
                              type="radio"
                              name={`poll-${poll.id}`}
                              value={option.id}
                              checked={
                                selectedVotes[poll.id] === option.id
                              }
                              disabled={!isOpen || submitted || isVoting}
                              onChange={() =>
                                setSelectedVotes((previous) => ({
                                  ...previous,
                                  [poll.id]: option.id,
                                }))
                              }
                            />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>

                      <div className="poll-bottom">
                        <span>
                          Participant totals not yet available
                        </span>
                        <button
                          className="vote-button"
                          disabled={
                            !isOpen ||
                            !selectedVotes[poll.id] ||
                            submitted ||
                            isVoting
                          }
                          onClick={() => handleVote(poll.id)}
                        >
                          {!isOpen
                            ? 'Poll closed'
                            : isVoting
                              ? 'Submitting...'
                              : submitted
                                ? 'Vote recorded'
                                : 'Submit vote'}
                        </button>
                      </div>

                      {voteMessage && (
                        <p
                          className={
                            voteMessage.type === 'error'
                              ? 'auth-error'
                              : 'demo-notice'
                          }
                        >
                          {voteMessage.message}
                        </p>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}

        {/* Participation */}
        {activeTab === 'My participation' && (
          <section className="content-page">
            <div className="page-heading">
              <div className="section-kicker">YOUR COMMUNITY JOURNEY</div>
              <h1>My participation</h1>
              <p>
                Review your participation activity and server-confirmed votes.
              </p>
            </div>

            <div className="participation-summary">
              <div className="participation-summary-icon">✓</div>
              <div>
                <span className="stat-label">
                  CONFIRMED VOTES THIS SESSION
                </span>
                <strong>{submittedPolls.length}</strong>
                <p>
                  This count reflects votes confirmed during the current
                  application session, not your full account history.
                </p>
              </div>
            </div>

            {submittedPolls.length === 0 ? (
              <div className="empty-state participation-empty">
                <div className="empty-state-icon">◷</div>
                <h3>Your participation history starts here</h3>
                <p>
                  Once the server accepts a vote, your confirmation will
                  appear here.
                </p>
                <button
                  className="secondary-button"
                  onClick={() => navigateTo('Explore polls')}
                >
                  Explore open polls <span>→</span>
                </button>
              </div>
            ) : (
              <div className="activity-history">
                {submittedPolls.map((pollId) => {
                  const poll = polls.find((item) => item.id === pollId)

                  return (
                    <div className="history-row" key={pollId}>
                      <span className="history-check">✓</span>
                      <div>
                        <strong>{poll?.title || 'Community poll'}</strong>
                        <p>Vote accepted by the OneHuman server</p>
                      </div>
                      <span className="history-status">CONFIRMED</span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        )}

        <footer className="main-footer">
          <span>© 2026 OneHuman. One human, one voice.</span>
          <span>Privacy by design · Secure participation</span>
        </footer>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="mobile-navigation">
        {navigationItems.map((item) => (
          <button
            key={item.name}
            className={activeTab === item.name ? 'active' : ''}
            onClick={() => navigateTo(item.name)}
          >
            <span className="mobile-nav-icon">{item.icon}</span>
            <span>{item.name === 'My participation' ? 'My activity' : item.name === 'Explore polls' ? 'Explore' : 'Home'}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

export default App
