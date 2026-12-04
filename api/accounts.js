const { authenticate, send, errorResponse } = require('../server/auth');
const { canAssignAccount } = require('../server/authorization');

const roles = new Set(['facility_admin','supervisor','counter','reader','purchase','cpo','mo','moh','dc','ac','com']);

module.exports = async function handler(req, res) {
  if (!['GET','POST'].includes(req.method)) return send(res, 405, { error: 'Method not allowed.' });
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const { admin, user, profile } = auth;
    const manager = ['facility_admin','cpo','mo','moh','dc','ac','com'].includes(profile.role);
    if (!manager) return send(res, 403, { error: 'Only an administrator for your branch can manage accounts.' });

    if (req.method === 'GET') {
      const { data: sites, error: scopeError } = await admin.rpc('account_scope_sites', { manager: user.id });
      if (scopeError) throw scopeError;
      const ids = (sites || []).map(site => site.id);
      if (!ids.length) return send(res, 200, {accounts:[],total:0,page:0,page_size:100});
      const requestedSite=String(req.query?.facility_id||'');
      if(requestedSite&&!ids.includes(requestedSite))return send(res,403,{error:'That facility is outside your account-management scope.'});
      const requestedRole=String(req.query?.role||'');
      if(requestedRole&&!roles.has(requestedRole))return send(res,400,{error:'Choose a valid role filter.'});
      const page=Math.max(0,Math.min(100000,Number.parseInt(req.query?.page,10)||0));
      const pageSize=Math.max(1,Math.min(200,Number.parseInt(req.query?.page_size,10)||100));
      const search=String(req.query?.search||'').replace(/[^\p{L}\p{N}@._+\- ]/gu,'').trim().slice(0,80);
      let query=admin.from('user_profiles').select('user_id,email,display_name,role,facility_id,active,created_at',{count:'exact'})
        .in('facility_id',requestedSite?[requestedSite]:ids).order('display_name',{ascending:true})
        .range(page*pageSize,page*pageSize+pageSize-1);
      if(requestedRole)query=query.eq('role',requestedRole);
      if(search)query=query.or(`display_name.ilike.%${search}%,email.ilike.%${search}%`);
      const { data, count, error } = await query;
      if (error) throw error;
      return send(res, 200, {accounts:data||[],total:count||0,page,page_size:pageSize});
    }

    const body = req.body || {};
    const email = String(body.email || '').trim().toLowerCase();
    const displayName = String(body.display_name || '').trim();
    const facilityId = String(body.facility_id || '').trim();
    const role = String(body.role || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return send(res, 400, { error: 'Enter a valid work email.' });
    if (!displayName || displayName.length > 100) return send(res, 400, { error: 'Enter a name up to 100 characters.' });
    if (!facilityId || !roles.has(role)) return send(res, 400, { error: 'Choose a valid facility and role.' });

    const { data: facilityRows, error: facilitiesError } = await admin.from('facilities').select('id,parent_id,type,active');
    if (facilitiesError) throw facilitiesError;
    const facilityMap = new Map((facilityRows || []).filter(site=>site.active).map(site=>[site.id,site]));
    if (!canAssignAccount(profile, facilityId, role, facilityMap)) return send(res, 403, { error: 'You cannot assign this role at that facility.' });

    const { data: allowed, error: permissionError } = await admin.rpc('can_assign_account', {
      target: facilityId, assigned_role: role, manager: user.id
    });
    if (permissionError) throw permissionError;
    if (!allowed) return send(res, 403, { error: 'You cannot assign this role at that facility.' });

    const appUrl = process.env.KDMC_APP_URL;
    if (!appUrl) return send(res, 503, { error: 'Account invitation URL is not configured.' });
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { display_name: displayName },
      redirectTo: `${appUrl.replace(/\/$/, '')}/`
    });
    if (inviteError) return send(res, inviteError.status === 422 ? 409 : 400, { error: inviteError.status === 422 ? 'An account already exists for this email.' : 'The invitation could not be sent. Check the email delivery configuration.' });

    const { error: insertError } = await admin.from('user_profiles').insert({
      user_id: invited.user.id, email, display_name: displayName, role, facility_id: facilityId, invited_by:user.id, active: true
    });
    if (insertError) {
      await admin.auth.admin.deleteUser(invited.user.id);
      if (insertError.code === '23505') return send(res, 409, { error: 'An account is already assigned for this email.' });
      throw insertError;
    }
    return send(res, 201, { invited: true });
  } catch (error) { return errorResponse(res, error); }
};
