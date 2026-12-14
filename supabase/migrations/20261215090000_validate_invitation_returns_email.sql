-- validate_invitation: include the bound email in the ok response so the
-- invite-accept form can prefill (and lock) the email field instead of
-- making the invitee retype the address the link was sent to.
--
-- Security: the email is returned ONLY for a valid (ok) token — the same
-- minimization as recipient/role/message. Non-ok states still return only
-- valid/reason/expires_at. Membership binding is unchanged: acceptance
-- still requires the authenticated, confirmed email to match server-side.
create or replace function public.validate_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_row public.clinic_invitations%rowtype;
  v_clinic text;
  v_inviter text;
  v_reason text;
begin
  if p_token is null or char_length(p_token) <> 64 or p_token !~ '^[0-9a-f]+$' then
    return jsonb_build_object('valid', false, 'reason', 'invalid');
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into v_row from public.clinic_invitations where token_hash = v_hash;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'invalid');
  end if;

  v_reason := case
    when v_row.accepted_at is not null then 'accepted'
    when v_row.revoked_at is not null then 'revoked'
    when v_row.expires_at <= now() then 'expired'
    else 'ok' end;

  select clinic_name into v_clinic from public.clinic_settings where id;
  select split_part(btrim(full_name), ' ', 1) into v_inviter from public.staff where id = v_row.created_by;

  -- Non-ok states disclose nothing beyond the reason + expiry: holders of
  -- expired/revoked/consumed links learn no recipient, email or inviter details.
  if v_reason <> 'ok' then
    return jsonb_build_object('valid', false, 'reason', v_reason, 'expires_at', v_row.expires_at);
  end if;

  return jsonb_build_object(
    'valid', true,
    'reason', v_reason,
    'email', v_row.email,
    'recipient_name', v_row.recipient_name,
    'role', v_row.role,
    'expires_at', v_row.expires_at,
    'clinic_name', coalesce(v_clinic, 'DentalLife'),
    'inviter_name', v_inviter,
    'message', v_row.message);
end;
$$;

revoke all on function public.validate_invitation(text) from public;
grant execute on function public.validate_invitation(text) to anon, authenticated;
