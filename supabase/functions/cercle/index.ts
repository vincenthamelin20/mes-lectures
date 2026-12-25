// Le lien privé envoyé à l'adresse du destinataire sert de preuve d'accès.
import { createClient } from 'npm:@supabase/supabase-js@2'

const headers = {
  'Access-Control-Allow-Origin': 'https://vincenthamelin20.github.io',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
}
const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return reply(405)
  try {
    const { email, password, code } = await req.json()
    if (typeof email !== 'string' || email.length > 254 ||
        typeof code !== 'string' || !/^[a-f0-9-]{72}$/.test(code) ||
        typeof password !== 'string' || password.length < 12 ||
        new TextEncoder().encode(password).length > 72) return reply(400)
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await admin.rpc('activer_cercle', { adresse_mail: email, code })
    if (error) return reply(503)
    if (!data) return reply(403)
    const result = await admin.auth.admin.createUser({ email: data, password, email_confirm: true })
    return reply(result.error ? 409 : 200)
  } catch { return reply(400) }
})
