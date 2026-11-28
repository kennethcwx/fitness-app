'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { env } from '@/lib/env'

// Sign-in uses a 6-digit email code instead of a magic link. On iPhone a
// home-screen web app keeps its own cookies, so a link that opens in Safari
// would sign in Safari, not the app.

export async function sendCode(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  if (email !== env.allowedEmail()) {
    redirect('/login?error=' + encodeURIComponent('That email is not allowed.'))
  }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  })
  if (error) redirect('/login?error=' + encodeURIComponent(error.message))
  redirect('/login?step=code&email=' + encodeURIComponent(email))
}

export async function verifyCode(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const token = String(formData.get('token') ?? '').replace(/\s/g, '')
  if (email !== env.allowedEmail()) redirect('/login')
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
  if (error) {
    redirect(
      '/login?step=code&email=' + encodeURIComponent(email) + '&error=' + encodeURIComponent(error.message),
    )
  }
  redirect('/')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}
