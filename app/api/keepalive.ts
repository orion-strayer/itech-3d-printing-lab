// Vercel Schedule "supabase-keepalive" (app/vercel.json): one small database request a day
// keeps the free Supabase project from being paused after 7 idle days.

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    return Response.json({ ok: false, error: 'Supabase environment variables are not set' }, { status: 500 })
  }

  const res = await fetch(`${url}/rest/v1/rpc/ping`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: '{}',
  })
  const body = await res.text()
  return Response.json({ ok: res.ok, status: res.status, body }, { status: res.ok ? 200 : 502 })
}
