import { signIn } from './actions'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams

  return (
    <main className="screen login">
      <h1 className="display">Sign in</h1>
      <form action={signIn} className="stack">
        <label className="field">
          <span className="label">Email</span>
          <input name="email" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className="field">
          <span className="label">Password</span>
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="btn btn-primary" type="submit">Sign in</button>
      </form>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </main>
  )
}
