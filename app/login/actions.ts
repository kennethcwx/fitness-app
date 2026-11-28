'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { env } from '@/lib/env'

// Email + password sign-in. Sign-ups are disabled in Supabase, so only the
// user created in the dashboard can sign in. No emails are sent, which avoids
// needing custom SMTP and keeps the home-screen app's session self-contained.

export async function signIn(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  if (email !== env.allowedEmail()) {
    redirect('/login?error=' + encodeURIComponent('Email or password is wrong.'))
  }
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) redirect('/login?error=' + encodeURIComponent('Email or password is wrong.'))
  redirect('/')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}
