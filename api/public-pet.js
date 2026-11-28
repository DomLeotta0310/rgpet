// Public identification only; never return the full tutor row.
const fields='id,public_id,registro_id,nome,especie,raca,sexo,porte,peso,cor_pelagem,microchip,data_nascimento,idade,foto,saude,emergencia,vaccinations,is_lost,bairro_desaparecimento,cidade_desaparecimento,uf_desaparecimento,perdido_em,reencontrado_em';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET')return res.status(405).json({error:'Método não permitido'});
  const id=String(req.query.pet||'');
  if(!/^[a-zA-Z0-9_-]{3,128}$/.test(id))return res.status(400).json({error:'Código inválido'});
  const url=process.env.SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return res.status(503).json({error:'Serviço indisponível'});
  const headers={apikey:key,Authorization:'Bearer '+key};
  try{
    const p=await fetch(url+'/rest/v1/pets?public_id=eq.'+encodeURIComponent(id)+'&select='+fields+',tutor_id&limit=1',{headers});
    if(!p.ok)return res.status(502).json({error:'Consulta indisponível'});
    const [row]=await p.json();
    if(!row)return res.status(404).json({error:'Pet não encontrado'});
    const {tutor_id,...pet}=row;
    const t=await fetch(url+'/rest/v1/tutores?id=eq.'+encodeURIComponent(String(tutor_id))+'&select=nome,telefone,whatsapp&limit=1',{headers});
    if(!t.ok)return res.status(502).json({error:'Consulta indisponível'});
    const [tutor]=await t.json();
    return res.status(200).json({pet,tutor:tutor||null});
  }catch{return res.status(502).json({error:'Consulta indisponível'});}
}
