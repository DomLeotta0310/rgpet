-- Aplicar somente após validação em ambiente de teste.
CREATE OR REPLACE FUNCTION public.rgpet_claim_qr_push(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_pet bigint; v_user uuid; v_name text; v_devices jsonb; v_claim bigint;
begin
 if p_code is null or length(p_code) not between 3 and 128 then return null; end if;
 select p.id,t.auth_user_id,p.nome into v_pet,v_user,v_name from public.pets p join public.tutores t on t.id=p.tutor_id where p.public_id=p_code and t.notificar_leitura_qr is true limit 1;
 if v_user is null then return null; end if;
 select jsonb_agg(to_jsonb(d)) into v_devices from (select endpoint,p256dh,auth_key from public.rgpet_push_devices where user_id=v_user order by updated_at desc limit 10) d;
 if v_devices is null then return null; end if;
 insert into public.rgpet_qr_push_cooldown(pet_id,last_sent) values(v_pet,now()) on conflict(pet_id) do update set last_sent=excluded.last_sent where rgpet_qr_push_cooldown.last_sent<now()-interval '30 minutes' returning pet_id into v_claim;
 if v_claim is null then return null; end if;
 return jsonb_build_object('name',v_name,'devices',v_devices);
end; $function$;
