/** IDs must come from rows already read with the caller's RLS, never arbitrary caller input. */
export async function readActorNames(ids: (string | null | undefined)[]) {
  const unique=[...new Set(ids.filter((id):id is string=>!!id && (/^[0-9a-f-]{36}$/i.test(id)||id.includes("@"))))];
  if(!unique.length)return {} as Record<string,string>;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {data,error:authError}=await supabaseAdmin.auth.admin.listUsers({perPage:1000});if(authError)throw authError;
  const visibleIds=unique.map(id=>data.users.find(u=>u.id===id||u.email===id)?.id).filter((id):id is string=>!!id);
  if(!visibleIds.length)return Object.fromEntries(unique.map(id=>[id,id.includes("@")?id:"—"]));
  const {data:profiles,error}=await supabaseAdmin.from("user_roles").select("user_id,display_name").in("user_id",visibleIds);
  if(error)throw error;
  const out:Record<string,string>={};
  for(const id of unique){const user=data.users.find(u=>u.id===id||u.email===id);const name=profiles?.find(p=>p.user_id===user?.id)?.display_name?.trim()||user?.email||'—';out[id]=name;if(user?.email)out[user.email]=name;}
  return out;
}