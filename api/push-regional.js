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
 const claims=enc(JSON.stringify({aud:url.origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://rgpet.vercel.app'}));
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
 return fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'vapid t='+jwt+', k='+enc(pub),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'normal'},body,signal:AbortSignal.timeout(8000)});
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).end();
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,anon=process.env.SUPABASE_ANON_KEY;
 const bearer=String(req.headers.authorization||''),petId=String(req.body?.petId||'');
 if(!base||!key||!anon||!process.env.VAPID_PRIVATE_KEY||!process.env.VAPID_PUBLIC_KEY)return res.status(503).end();
 if(!/^Bearer [^\s]+$/.test(bearer)||!/^\d{1,18}$/.test(petId))return res.status(400).end();
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 try{
 const identity=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:bearer},signal:AbortSignal.timeout(5000)});
 if(!identity.ok)return res.status(401).end();
 const user=await identity.json();
 if(!user.email_confirmed_at)return res.status(403).end();
 const claim=await fetch(base+'/rest/v1/rpc/rgpet_claim_regional_push',{method:'POST',headers,body:JSON.stringify({p_pet_id:petId,p_actor:user.id,p_admin:user.app_metadata?.petfiq_admin===true}),signal:AbortSignal.timeout(5000)});
 if(!claim.ok)return res.status(502).end();
 const data=await claim.json();
 if(!data)return res.status(200).json({claimed:false});
 const update=new URLSearchParams({pet_id:'eq.'+data.pet_id,lost_at:'eq.'+data.lost_at,status:'eq.processing'});
 const finish=async(status,accepted,failed)=>fetch(base+'/rest/v1/rgpet_regional_alert_queue?'+update,{method:'PATCH',headers,body:JSON.stringify({status,accepted_count:accepted,failed_count:failed}),signal:AbortSignal.timeout(5000)});
 const devices=data.devices||[];
 if(devices.length>100){await finish('failed',0,devices.length);return res.status(503).json({error:'Limite de lote excedido'});}
 const location=[data.bairro,data.cidade,data.uf].filter(Boolean).join(', ').slice(0,100);
 const payload={title:'🚨 Pet desaparecido na sua região!',body:String(data.name||'Um pet').slice(0,60)+(data.breed?', '+String(data.breed).slice(0,45):'')+' desapareceu em '+location+'. Compartilhe e ajude uma família a reencontrar seu melhor amigo. 🐾',url:'/?pet='+encodeURIComponent(data.public_id),tag:'rgpet-regional-'+petId};
 const results=await Promise.allSettled(devices.map(async sub=>(await sendPush(sub,payload)).ok));
 const accepted=results.filter(r=>r.status==='fulfilled'&&r.value).length,failed=devices.length-accepted;
 const saved=await finish(failed?'failed':'sent',accepted,failed);
 console.info('rgpet_regional_delivery',JSON.stringify({petId,accepted,failed}));
 if(!saved.ok)return res.status(502).end();
 return res.status(200).json({claimed:true,accepted,failed});
 }catch(_){return res.status(502).end();}
};
