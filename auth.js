import { createClient } from '@supabase/supabase-js';

(() => {
  const config = window.KDMC_AUTH_CONFIG || {};
  const required = config.required === true;
  const configured = Boolean(config.url && config.anonKey);
  const client = configured ? createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  }) : null;
  const api = async (path, options = {}) => {
    const { data } = await client.auth.getSession();
    const response = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(data.session?.access_token ? { Authorization: `Bearer ${data.session.access_token}` } : {}), ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'The account service could not complete that request.');
    return body;
  };
  window.KDMCAuth = {
    configured,
    required,
    signIn: (email, password) => client.auth.signInWithPassword({ email: email.trim(), password }),
    signOut: () => client.auth.signOut(),
    resetPassword: email => client.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }),
    getSession: async () => (await client.auth.getSession()).data.session,
    getProfile: () => api('/api/me'),
    listAccounts: filters => api('/api/accounts'+(filters?'?'+new URLSearchParams(filters).toString():'')),
    createAccount: input => api('/api/accounts', { method: 'POST', body: JSON.stringify(input) }),
    onAuthChange: callback => client.auth.onAuthStateChange((event, session) => callback(event, session))
  };
  const gate = document.querySelector('#auth-gate');
  const message = document.querySelector('#auth-message');
  const authForm = document.querySelector('#auth-form');
  const passwordUpdateForm = document.querySelector('#password-update-form');
  const appNodes = ['header', '.demo-notice', '#layout', '.app-credit', '#flash'];
  const setLocked = locked => {
    gate.hidden = !locked;
    appNodes.forEach(selector => { const node = document.querySelector(selector); if (node) node.hidden = locked; });
    document.querySelector('#auth-data-notice').hidden = locked;
    document.querySelector('.role-switch').hidden = true;
    document.querySelector('#account-control').hidden = locked;
  };
  const showMessage = text => { message.textContent = text || ''; };
  const showPasswordUpdate = () => { authForm.hidden = true;passwordUpdateForm.hidden = false;document.querySelector('.auth-links').hidden = true;showMessage('Choose a password to activate your account. Use at least 12 characters.'); };
  const enter = async () => {
    try {
      const profile = await api('/api/me');
      setLocked(false);
      document.querySelector('#account-label').textContent = `${profile.display_name || profile.email} · ${profile.facility.name}`;
      document.dispatchEvent(new CustomEvent('kdmc:authenticated', { detail: profile }));
      showMessage('');
    } catch (error) {
      await client.auth.signOut();
      setLocked(true);
      showMessage(error.message || 'Your account is not active. Contact your administrator.');
    }
  };
  if (!configured && !required) return;
  setLocked(true);
  if (!configured) {
    document.querySelectorAll('#auth-form input,#auth-form button,#reset-password').forEach(control=>control.disabled=true);
    showMessage('Sign-in is unavailable until the account service is configured. Contact the system administrator.');
    return;
  }
  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    showMessage('Signing in…');
    const { error } = await client.auth.signInWithPassword({ email: form.elements.email.value.trim(), password: form.elements.password.value });
    if (error) { showMessage('Email or password was not accepted.'); submit.disabled = false; return; }
    await enter();
    submit.disabled = false;
  });
  document.querySelector('#reset-password').addEventListener('click', async () => {
    const email = document.querySelector('#auth-form').elements.email.value.trim();
    if (!email) { showMessage('Enter your account email first.'); return; }
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
    showMessage(error ? 'Password reset could not be sent. Contact your administrator.' : 'If that account exists, a password reset email has been sent.');
  });
  passwordUpdateForm.addEventListener('submit', async event => {
    event.preventDefault();
    const password=passwordUpdateForm.elements.password.value;
    if(password.length<12){showMessage('Use a password with at least 12 characters.');return;}
    if(password!==passwordUpdateForm.elements.confirm.value){showMessage('The passwords do not match.');return;}
    const {error}=await client.auth.updateUser({password});
    if(error){showMessage('The password could not be saved. Request a new invitation or reset link.');return;}
    history.replaceState(null,'',location.pathname+location.search);
    await enter();
  });
  document.addEventListener('click', async event => {
    if (!event.target.closest('[data-auth-action="signout"]')) return;
    await client.auth.signOut();
    location.reload();
  });
  client.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') location.reload();if(event==='PASSWORD_RECOVERY')showPasswordUpdate(); });
  const invitationFlow=['invite','recovery'].includes(new URLSearchParams(location.hash.slice(1)).get('type'));
  if(invitationFlow)showPasswordUpdate();
  client.auth.getSession().then(({ data }) => data.session ? (invitationFlow?null:enter()) : setLocked(true));
})();
