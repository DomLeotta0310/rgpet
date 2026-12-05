const fs = require('node:fs');
const path = require('node:path');
const required = ['index.html','foto-publica.js','sw.js','manifest.json','manifest-admin.json','manifest-admin-standalone.json','rg-petfiq-gold-v2-180.png','rg-petfiq-gold-v2-32.png','rg-petfiq-gold-v2-192.png','rg-petfiq-gold-v2-512.png','petfiq-admin-icon.svg'];
fs.rmSync('dist',{recursive:true,force:true});
fs.mkdirSync('dist');
for(const file of required) fs.copyFileSync(file,path.join('dist',file));
for(const file of fs.readdirSync('.',{withFileTypes:true})) {
  if(file.isFile() && /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(png|jpe?g|webp|svg|ico|gif|woff2?|css)$/i.test(file.name)) fs.copyFileSync(file.name,path.join('dist',file.name));
}
console.log('Static files prepared; API source and repository metadata excluded.');
