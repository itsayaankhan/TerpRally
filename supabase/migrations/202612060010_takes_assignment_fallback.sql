create function rally.assign_takes_or_fallback(p_id uuid, p_opens timestamptz)
returns text language plpgsql as $$
begin
  perform rally.assign_takes(p_id, p_opens);
  return null;
exception when data_exception or integrity_constraint_violation then
  -- The failed assignment is rolled back before marking voting as unavailable.
  -- With no completed comparisons, championship scoring uses the objective games.
  update rally.sessions set takes_assigned = true
    where id = p_id and not takes_assigned;
  return sqlstate;
end;
$$;

revoke all on function rally.assign_takes_or_fallback(uuid,timestamptz) from public;
