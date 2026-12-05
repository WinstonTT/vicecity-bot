#!/bin/sh
# (côté Claude) recopie les modules depuis le dossier de travail, fabrique principal.mjs et régénère manifest.json
set -e
cd "$(dirname "$0")"
S=${1:-/mnt/user-data/outputs/ViceCityFR-Bot}
for f in $S/*.mjs; do b=$(basename $f); [ "$b" = index.mjs ] || cp $f .; done
sed "s/\['index.mjs','niveaux.mjs'/['principal.mjs','niveaux.mjs'/" $S/index.mjs > principal.mjs
node -e "
const fs=require('fs'),c=require('crypto');const f={};
for(const n of fs.readdirSync('.').sort())if(/^[a-z0-9-]+\.mjs\$/.test(n))f[n]=c.createHash('sha256').update(fs.readFileSync(n)).digest('hex');
fs.writeFileSync('manifest.json',JSON.stringify({files:f},null,1))"
