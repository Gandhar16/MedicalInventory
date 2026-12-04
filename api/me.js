const { authenticate, send, errorResponse } = require('../server/auth');
const { profileScope } = require('../server/authorization');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
  try {
    const auth = await authenticate(req, res);
    if (!auth) return;
    const { admin, profile, user } = auth;
    const [{ data: facility, error: facilityError }, { data: scope, error: scopeError }, { data: facilityRows, error: facilitiesError }] = await Promise.all([
      admin.from('facilities').select('id,name,type,parent_id').eq('id', profile.facility_id).eq('active',true).single(),
      admin.rpc('account_scope_sites', { manager: user.id }),
      admin.from('facilities').select('id,name,type,parent_id,active')
    ]);
    if (facilityError) throw facilityError;
    if (scopeError) throw scopeError;
    if (facilitiesError) throw facilitiesError;
    const expected=profileScope(profile,new Map((facilityRows||[]).map(site=>[site.id,site]))).map(site=>site.id).sort();
    const actual=(scope||[]).map(site=>site.id).sort();
    if(expected.length!==actual.length||expected.some((id,index)=>id!==actual[index]))
      throw Object.assign(new Error('The account scope policy is inconsistent with the facility roster.'),{status:503});
    const elevated = ['facility_admin','cpo','mo','moh','dc','ac','com'].includes(profile.role);
    return send(res, 200, {
      ...profile,
      facility,
      scope: scope || [],
      can_manage_accounts: elevated
    });
  } catch (error) { return errorResponse(res, error); }
};
