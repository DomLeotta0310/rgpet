const crypto = require('node:crypto');
const b64 = x => Buffer.from(x,'base64url');
const enc = x => Buffer.from(x).toString('base64url');
const allowed = u => u.protocol==='https:' && !u.username && !u.password && !u.port && (u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='wns2-by3p.notify.windows.com'||u.hostname.endsWith('.notify.windows.com'));
async function sendPush(sub,payload){
 const url=new URL(sub.endpoint);
 if(!allowed(url)) throw Error('unsupported endpoint');
 const pub=b64(process.env.VAPID_PUBLIC_KEY), priv=b64(process.env.VAPID_PRIVATE_KEY);
 if(pub.length!==65||priv.length!==32)throw Error('invalid key');
 const key=crypto.createPrivateKey({key:{kty:'EC',crv:'P-256',x:enc(pub.subarray(1,33)),y:enc(pub.subarray(33)),d:enc(priv)},format:'jwk'});
 const head=enc(JSON.stringify({typ:'JWT',alg:'ES256'}));
 const claims=enc(JSON.stringify({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://rgpet.netlify.app'}));
 const jwt=head+'.'+claims+'.'+enc(crypto.sign('sha256',Buffer.from(head+'.'+claims),{key,dsaEncoding:'ieee-p1363'}));
 const client=b64(sub.p256dh), auth=b64(sub.auth_key);
 if(client.length!==65||auth.length!==16)throw Error('invalid subscription');
 const ecdh=crypto.createECDH('prime256v1');const server=ecdh.generateKeys();const shared=ecdh.computeSecret(client);
 const hkdf=(ikm,salt,info,len)=>Buffer.from(crypto.hkdfSync('sha256',ikm,salt,info,len));
 const ikm=hkdf(shared,auth,Buffer.concat([Buffer.from('WebPush: info\0'),client,server]),32);
 const salt=crypto.randomBytes(16);
 const cek=hkdf(ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16);
 const nonce=hkdf(ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12);
 const cipher=crypto.createCipheriv('aes-128-gcm',cek,nonce);
 const encrypted=Buffer.concat([cipher.update(Buffer.concat([Buffer.from(JSON.stringify(payload)),Buffer.from([2])])),cipher.final(),cipher.getAuthTag()]);
 const rs=Buffer.alloc(4);rs.writeUInt32BE(4096);
 const body=Buffer.concat([salt,rs,Buffer.from([server.length]),server,encrypted]);
 return fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'vapid t='+jwt+', k='+enc(pub),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'60',Urgency:'normal'},body,signal:AbortSignal.timeout(8000)});
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'Método inválido'});
 const base=process.env.SUPABASE_URL, anon=process.env.SUPABASE_ANON_KEY;
 if(!base||!anon||!process.env.VAPID_PRIVATE_KEY)return res.status(503).json({error:'Envio indisponível'});
 const bearer=String(req.headers.authorization||'');
 const endpoint=req.body?.endpoint;
 if(!/^Bearer [^\s]+$/.test(bearer)||typeof endpoint!=='string'||endpoint.length>2048)return res.status(400).json({error:'Solicitação inválida'});
 const headers={apikey:anon,Authorization:bearer};
 try{
 const identity=await fetch(base+'/auth/v1/user',{headers,signal:AbortSignal.timeout(5000)});
 if(!identity.ok)return res.status(401).json({error:'Sessão inválida'});
 const user=await identity.json();if(!user.email_confirmed_at||user.app_metadata?.petfiq_admin===true)return res.status(403).json({error:'Conta de tutor necessária'});
 const query=new URLSearchParams({endpoint:'eq.'+endpoint,user_id:'eq.'+user.id,select:'endpoint,p256dh,auth_key,updated_at',limit:'1'});
 const response=await fetch(base+'/rest/v1/rgpet_push_devices?'+query,{headers,signal:AbortSignal.timeout(5000)});
 if(!response.ok)return res.status(502).json({error:'Falha na consulta'});
 const [sub]=await response.json();if(!sub)return res.status(404).json({error:'Celular não registrado'});
 const result=await sendPush(sub,{title:'RG Pet — Notificação de teste',body:'Seu celular está conectado aos avisos do RG Pet.',url:'/',tag:'rgpet-test'});
 if(result.status===404||result.status===410)return res.status(410).json({error:'Inscrição expirada. Desative e ative novamente.'});
 if(!result.ok)return res.status(502).json({error:'O serviço de entrega recusou o aviso'});
 return res.status(200).json({ok:true});
 }catch(_){return res.status(502).json({error:'Não foi possível enviar o teste'});}
};
