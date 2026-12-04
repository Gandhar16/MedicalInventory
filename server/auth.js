const { createClient } = require('@supabase/supabase-js');

function clients() {
  const { KDMC_SUPABASE_URL: url, KDMC_SUPABASE_ANON_KEY: anon, KDMC_SUPABASE_SERVER_KEY: serverKey } = process.env;
  if (!url || !anon || !serverKey) throw Object.assign(new Error('Account service is not configured.'), { status: 503 });
  return {
    public: createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }),
    admin: createClient(url, serverKey, { auth: { persistSession: false, autoRefreshToken: false } })
  };
}

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

async function authenticate(req, res) {
  if (req.method === 'OPTIONS') { res.status(204).end(); return null; }
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) { send(res, 401, { error: 'Sign in to continue.' }); return null; }
  const { public: publicClient, admin } = clients();
  const { data, error } = await publicClient.auth.getUser(token);
  if (error || !data.user) { send(res, 401, { error: 'Your session has expired. Sign in again.' }); return null; }
  const { data: profile, error: profileError } = await admin.from('user_profiles')
    .select('user_id,email,display_name,role,facility_id,active').eq('user_id', data.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile?.active) { send(res, 403, { error: 'This account is not assigned or has been disabled.' }); return null; }
  return { admin, user: data.user, profile };
}

function errorResponse(res, error) {
  console.error('KDMC account API error:', error.message);
  send(res, error.status || 500, { error: error.status ? error.message : 'The account service could not complete that request.' });
}

module.exports = { authenticate, send, errorResponse };
