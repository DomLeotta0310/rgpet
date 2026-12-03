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
 return fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'vapid t='+jwt+', k='+enc(pub),'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'3600',Urgency:'normal'},body,signal:AbortSignal.timeout(8000)});
}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).end();
 const code=req.body?.code;
 if(typeof code!=='string'||code.length<3||code.length>128)return res.status(400).end();
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key||!process.env.VAPID_PRIVATE_KEY)return res.status(503).end();
 try{
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const claim=await fetch(base+'/rest/v1/rpc/rgpet_claim_qr_push',{method:'POST',headers,body:JSON.stringify({p_code:code}),signal:AbortSignal.timeout(5000)});
 if(!claim.ok){console.warn('rgpet_push_qr_claim_failed',claim.status);return res.status(502).end();}
 const data=await claim.json();
 if(data?.devices?.length){
 const payload={title:'RG Pet — Identificação acessada',body:'Alguém acessou a identificação de '+String(data.name||'seu pet').trim().slice(0,100)+'.',url:'/',tag:'rgpet-qr-'+code};
 const results=await Promise.allSettled(data.devices.map(async sub=>{const result=await sendPush(sub,payload);return {status:result.status,ok:result.ok};}));
 console.info('rgpet_push_qr_delivery',JSON.stringify(results.map(r=>r.status==='fulfilled'?r.value:{error:'transport_failure'})));
 // Preserve registration on delivery failure until the device can renew it explicitly.
 // Never treat an attempted delivery as confirmation of receipt.
 }
 if(!data?.devices?.length)console.info('rgpet_push_qr_no_claim');
 return res.status(204).end();
 }catch(_){return res.status(502).end();}
};
