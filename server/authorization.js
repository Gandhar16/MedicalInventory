const officerRoles = new Set(['cpo','mo','moh','dc','ac','com']);
const accountRoles = new Set(['facility_admin','supervisor','counter','reader','purchase',...officerRoles]);

function isDescendantOrSelf(facilities, rootId, targetId) {
  const visited = new Set();
  let current = facilities.get(targetId);
  while (current && !visited.has(current.id)) {
    if (current.id === rootId) return true;
    visited.add(current.id);
    current = current.parent_id ? facilities.get(current.parent_id) : null;
  }
  return false;
}

function canAssignAccount(manager, targetId, assignedRole, facilities) {
  if (!manager?.active || !['facility_admin',...officerRoles].includes(manager.role) || !accountRoles.has(assignedRole)) return false;
  if (!facilities.has(targetId) || !isDescendantOrSelf(facilities, manager.facility_id, targetId)) return false;
  if (assignedRole === 'counter' && !['HWC','UPHC','RPHC'].includes(facilities.get(targetId).type)) return false;
  const centralOnly = assignedRole === 'purchase' || officerRoles.has(assignedRole);
  if (centralOnly && targetId !== 'cds') return false;
  if (assignedRole === 'purchase' && (manager.role !== 'facility_admin' || manager.facility_id !== 'cds')) return false;
  if (!centralOnly && targetId === 'cds' && !['facility_admin','supervisor','reader'].includes(assignedRole)) return false;
  return true;
}

function profileScope(profile, facilities) {
  if(!profile?.active)return [];
  const own=facilities.get(profile.facility_id);
  if(!own?.active)return [];
  const branchRoles=new Set(['facility_admin','supervisor',...officerRoles]);
  const inheritedRead=['counter','reader'].includes(profile.role)&&own.type!=='HWC';
  return [...facilities.values()].filter(site=>site.active&&(
    branchRoles.has(profile.role)||inheritedRead
      ? isDescendantOrSelf(facilities,profile.facility_id,site.id)
      : site.id===profile.facility_id
  ));
}

module.exports = { isDescendantOrSelf, canAssignAccount, profileScope };
