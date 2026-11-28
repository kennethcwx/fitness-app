import { sendCode, verifyCode } from './actions'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; email?: string; error?: string }>
}) {
  const { step, email, error } = await searchParams
  const codeStep = step === 'code' && email

  return (
    <main className="screen login">
      <h1 className="display">Sign in</h1>
      {codeStep ? (
        <form action={verifyCode} className="stack">
          <p className="muted">Enter the 6-digit code sent to {email}.</p>
          <input type="hidden" name="email" value={email} />
          <label className="field">
            <span className="label">Code</span>
            <input
              name="token"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,8}"
              required
              autoFocus
            />
          </label>
          <button className="btn btn-primary" type="submit">Sign in</button>
        </form>
      ) : (
        <form action={sendCode} className="stack">
          <label className="field">
            <span className="label">Email</span>
            <input name="email" type="email" autoComplete="email" required autoFocus />
          </label>
          <button className="btn btn-primary" type="submit">Send code</button>
        </form>
      )}
      {error ? <p className="error" role="alert">{error}</p> : null}
    </main>
  )
}
