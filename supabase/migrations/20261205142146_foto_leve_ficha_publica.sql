-- Não aplicar em produção sem avaliação da integração.
alter table public.pets
  add column foto_publica_leve text,
  add column foto_publica_visivel boolean not null default true,
  add constraint pets_foto_publica_leve_valida check (
    foto_publica_leve is null or (
      octet_length(foto_publica_leve) <= (length('data:image/jpeg;base64,') + 133332) and
      foto_publica_leve ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
    )
  );
-- Um cliente antigo pode salvar outra original sem escrever a miniatura.
create function public.rgpet_invalida_foto_publica_leve()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.foto is null or new.foto = '' or not new.foto_publica_visivel then
    new.foto_publica_leve := null;
  elsif tg_op = 'UPDATE' then
    if new.foto is distinct from old.foto and
       new.foto_publica_leve is not distinct from old.foto_publica_leve then
      new.foto_publica_leve := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.rgpet_invalida_foto_publica_leve() from public, anon, authenticated;
create trigger pets_invalida_foto_publica_leve
before insert or update of foto, foto_publica_leve, foto_publica_visivel on public.pets
for each row execute function public.rgpet_invalida_foto_publica_leve();

-- Mesma assinatura, permissões e vínculo. A foto original preserva a compatibilidade
-- para registros legados ainda sem miniatura.
CREATE OR REPLACE FUNCTION public.petfiq_public_pet(code text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select jsonb_build_object('pet',jsonb_build_object('id',p.id,'public_id',p.public_id,'registro_id',p.registro_id,'nome',p.nome,'especie',p.especie,'raca',p.raca,'sexo',p.sexo,'porte',p.porte,'peso',p.peso,'cor_pelagem',p.cor_pelagem,'microchip',p.microchip,'data_nascimento',p.data_nascimento,'idade',p.idade,'foto',case when not p.foto_publica_visivel then null else coalesce(p.foto_publica_leve,p.foto) end,'saude',p.saude,'emergencia',p.emergencia,'vaccinations',p.vaccinations,'is_lost',p.is_lost,'bairro_desaparecimento',p.bairro_desaparecimento,'cidade_desaparecimento',p.cidade_desaparecimento,'uf_desaparecimento',p.uf_desaparecimento),'tutor',jsonb_build_object('nome',t.nome,'telefone',t.telefone,'whatsapp',t.whatsapp)) from public.pets p join public.tutores t on t.id=p.tutor_id where p.public_id=code and code is not null and length(code) between 3 and 128 limit 1;
$function$;
