/* Run only against in-memory Postgres and a fully mocked local browser origin. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const deps = createRequire(path.join(process.env.RGPET_TEST_DEPS || root, 'package.json'));
const { PGlite } = deps('@electric-sql/pglite');
const { chromium } = deps('playwright');
const migration = (await fs.readdir(path.join(root,'supabase/migrations'))).find(n => n.endsWith('_foto_leve_ficha_publica.sql'));
assert.ok(migration);
const sql = await fs.readFile(path.join(root,'supabase/migrations',migration),'utf8');
const projection = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.petfiq_public_pet'));
const photoCase = 'case when not p.foto_publica_visivel then null else coalesce(p.foto_publica_leve,p.foto) end';
assert.ok(projection.includes(photoCase));
const baseline = projection.replace(photoCase,'p.foto');
const db = new PGlite();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox'] });
try {
  const html = await fs.readFile(path.join(root,'index.html'),'utf8');
  const fotoCode = await fs.readFile(path.join(root,'foto-publica.js'),'utf8');
  const lib = {
    'babel.min.js': await fs.readFile(deps.resolve('@babel/standalone/babel.min.js')),
    'react.production.min.js': await fs.readFile(path.join(path.dirname(deps.resolve('react/package.json')),'umd/react.production.min.js')),
    'react-dom.production.min.js': await fs.readFile(path.join(path.dirname(deps.resolve('react-dom/package.json')),'umd/react-dom.production.min.js'))
  };
  const noopClient = () => ({
    auth:{getSession:async()=>({data:{session:null},error:null}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
    rpc:async(name,args)=>{
      if(name==='registrar_leitura_petfiq')return {data:null,error:null};
      if(name==='petfiq_public_pet') {
        const response=await fetch('/ficticio/petfiq_public_pet',{method:'POST',body:JSON.stringify(args)});
        return {data:await response.json(),error:null};
      }
      throw Error('Serviço não simulado: '+name);
    }
  });
  const cols = ['registro_id','nome','especie','raca','sexo','porte','peso','cor_pelagem','microchip','data_nascimento','idade','foto','bairro_desaparecimento','cidade_desaparecimento','uf_desaparecimento'];
  await db.exec('create role anon; create role authenticated; create table public.tutores(id bigint primary key, nome text, telefone text, whatsapp text); create table public.pets(id bigint primary key,tutor_id bigint references public.tutores,public_id text unique, '+cols.map(n=>n+' text').join(',')+',saude jsonb,emergencia jsonb,vaccinations jsonb,is_lost boolean);');
  await db.exec(baseline+" revoke all on function public.petfiq_public_pet(text) from public; grant execute on function public.petfiq_public_pet(text) to anon,authenticated; insert into public.tutores values (1,'Tutor Fictício',null,null);");
  const context = await browser.newContext({serviceWorkers:'block', viewport:{width:393,height:820}});
  const page = await context.newPage();
  const fake = 'http://127.0.0.1:41379';
  const code = 'QR-FICTICIO-001';
  const perfil = async (id=code) => (await db.query('select public.petfiq_public_pet($1) as p',[id])).rows[0].p;
  let qrMocks=0;
  await context.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.hostname==='unpkg.com'){
      const file=url.pathname.split('/').at(-1);
      if(lib[file])return route.fulfill({contentType:'application/javascript',body:lib[file]});
      if(url.pathname.includes('supabase-js'))return route.fulfill({contentType:'application/javascript',body:'window.supabase={createClient:'+noopClient.toString()+'}'});
    }
    if(url.origin===fake){
      if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><script src="/foto-publica.js"></script>'});
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
      if(url.pathname==='/foto-publica.js')return route.fulfill({contentType:'application/javascript',body:fotoCode});
      if(url.pathname==='/ficticio/petfiq_public_pet')return route.fulfill({json:await perfil(JSON.parse(req.postData()).code)});
      if(url.pathname==='/api/push-qr'){qrMocks++;return route.fulfill({status:204});}
    }
    return route.abort(); // No other requests, including production, may leave this test.
  });
  await page.goto(fake+'/fixture');
  const gerar = async seed=>page.evaluate(seed=>{
    const c=document.createElement('canvas');
    c.width=1200;c.height=900;
    const ctx=c.getContext('2d');
    const pixels=ctx.createImageData(c.width,c.height);
    let n=seed;
    for(let i=0;i<pixels.data.length;i+=4){
      n=(Math.imul(n,1664525)+1013904223)>>>0;
      pixels.data.set([n>>>24,(n>>>12)&255,(n>>>4)&255,255],i);
    }
    ctx.putImageData(pixels,0,0);
    return c.toDataURL('image/jpeg',.93);
  },seed);
  const foto=await gerar(32), nova=await gerar(79);
  const preparar = (src, vis, antigo={})=>page.evaluate(([src,vis,antigo])=>window.RGPetFotoPublica.preparar(src,vis,antigo),[src,vis,antigo]);
  const leve=await preparar(foto,true), troca=await preparar(nova,true,{foto,...leve});
  const oculta=await preparar(nova,false,{foto:nova,...troca});
  assert.equal(oculta.foto_publica_leve,null);
  assert.ok(troca.foto_publica_leve!==leve.foto_publica_leve);
  assert.ok(leve.foto_publica_leve.length < 133356);
  assert.deepEqual(await preparar(foto,true,{foto,...leve}),leve);
  await assert.rejects(preparar('https://nao-acessar.invalid/a.jpg',true));
  assert.equal((await preparar('',true)).foto_publica_leve,null);

  await db.query("insert into public.pets(id,tutor_id,public_id,nome,especie,foto) values (1,1,$1,'Pet Fictício','Cão',$2)",[code,foto]);
  const antes=await perfil();
  await db.exec(sql);
  // Registros legados continuam com a foto até receberem uma miniatura.
  assert.deepEqual(await perfil(),antes);
  await db.query('update public.pets set foto_publica_leve=$1 where id=1',[leve.foto_publica_leve]);
  const depois=await perfil();
  assert.deepEqual({...depois,pet:{...depois.pet,foto}},antes);
  assert.equal(depois.pet.foto,leve.foto_publica_leve);
  await db.exec('set role anon');
  assert.deepEqual(await perfil(),depois);
  await assert.rejects(db.query('select foto from public.pets'),/permission denied/);
  await db.exec('reset role');
  await assert.rejects(db.query("update public.pets set foto_publica_leve='https://nao-acessar.invalid' where id=1"),/check constraint/);

  const shareSrc=await fs.readFile(path.join(root,'api/pet-share.js'),'utf8');
  const share= (await import('data:text/javascript;base64,'+Buffer.from(shareSrc).toString('base64'))).default;
  const renderShare=async () => {
    const prevFetch=globalThis.fetch, prevKey=process.env.SUPABASE_ANON_KEY, prevUrl=process.env.SUPABASE_URL;
    const h={};let status,body;
    process.env.SUPABASE_ANON_KEY='somente-ficticio';
    process.env.SUPABASE_URL='https://ficticio.invalid';
    globalThis.fetch=async(target,options)=>{
      assert.equal(target,'https://ficticio.invalid/rest/v1/rpc/petfiq_public_pet');
      assert.equal(JSON.parse(options.body).code,code);
      return {ok:true,json:()=>perfil()};
    };
    try {
      const res={setHeader:(k,v)=>h[k]=v,status(n){status=n;return this;},send(v){body=v;return this;},end(){return this;}};
      await share({method:'GET',query:{pet:code}},res);
      assert.equal(status,200);
      assert.equal(h['Cache-Control'],'no-store');
      return body;
    } finally {
      globalThis.fetch=prevFetch;
      if(prevKey===undefined)delete process.env.SUPABASE_ANON_KEY;else process.env.SUPABASE_ANON_KEY=prevKey;
      if(prevUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=prevUrl;
    }
  };
  assert.match(await renderShare(),/og:image/);

  const href=fake+'/?pet='+code;
  const abrir=async () => {
    await page.goto(href);
    await page.locator('.pub-foto').waitFor({state:'visible'});
    assert.equal(page.url(),href);
  };
  await abrir();
  assert.equal(await page.locator('.pub-foto img').getAttribute('src'),leve.foto_publica_leve);
  await db.query('update public.pets set foto=$1, foto_publica_leve=$2 where id=1',[nova,troca.foto_publica_leve]);
  await abrir();
  assert.equal(await page.locator('.pub-foto img').getAttribute('src'),troca.foto_publica_leve);
  await db.query('update public.pets set foto_publica_visivel=false where id=1');
  await abrir();
  assert.equal(await page.locator('.pub-foto img').count(),0);
  assert.equal((await perfil()).pet.foto,null);
  assert.doesNotMatch(await renderShare(),/og:image|twitter:image/);
  assert.equal((await db.query('select foto from public.pets where id=1')).rows[0].foto,nova);
  assert.equal((await db.query('select foto_publica_leve from public.pets where id=1')).rows[0].foto_publica_leve,null);
  // Simula cliente legado que substitui a original sem mandar nova miniatura.
  await db.query('update public.pets set foto_publica_visivel=true,foto_publica_leve=$1 where id=1',[troca.foto_publica_leve]);
  await db.query('update public.pets set foto=$1 where id=1',[foto]);
  assert.equal((await db.query('select foto_publica_leve from public.pets where id=1')).rows[0].foto_publica_leve,null);
  assert.equal((await perfil()).pet.foto,foto);
  assert.ok(qrMocks>=3,'Avisos ficaram restritos à simulação local.');
  assert.equal(await perfil('QR-NAO-CADASTRADO'),null);
  const bytes=o=>Buffer.byteLength(JSON.stringify(o));
  console.log(JSON.stringify({qr:code,payload_before_bytes:bytes(antes),payload_after_bytes:bytes(depois),percentage_less:100*(1-bytes(depois)/bytes(antes)),local_mock_notifications:qrMocks}));
} finally {
  await browser.close();
  await db.close();
}
