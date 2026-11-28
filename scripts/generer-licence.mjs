import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

const versionArg = process.argv[2];
if (!versionArg) {
  console.error('Usage : node scripts/generer-licence.mjs <version> (ex: 0.2.0)');
  process.exit(1);
}

const propre = versionArg.trim().replace(/^v/i, '');
const match = propre.match(/^(\d+)\.(\d+)\.(\d+)$/);
if (!match) {
  console.error(`Version invalide "${versionArg}". Format attendu : X.Y.Z (ex: 0.2.0 ou 1.0.0)`);
  process.exit(1);
}

const [, maj, fonc, corr] = match.map(Number);
if (maj === 0 && fonc === 1 && corr > 0) {
  console.log(
    `Note : v${propre} est un correctif (3e octet uniquement) si la précédente est 0.1.x : gratuit sans clé.`
  );
}

const keyPath = path.join(os.homedir(), '.rafiki-keys', 'licence-private.pem');
if (!fs.existsSync(keyPath)) {
  console.error(
    `Clé privée introuvable : ${keyPath}\nVeuillez générer la paire de clés Ed25519 dans ce dossier.`
  );
  process.exit(1);
}

const privateKeyPem = fs.readFileSync(keyPath, 'utf8');
const chargeUtile = Buffer.from(`RAFIKI-PAIE:v${propre}`, 'utf8');
const signature = crypto.sign(null, chargeUtile, privateKeyPem);
const cleLicence = `RAFIKI-${propre}-${signature.toString('base64url')}`;

console.log('\n==============================================================');
console.log(` CLÉ DE LICENCE OFFICIELLE — École RAFIKI v${propre}`);
console.log('==============================================================');
console.log(`\n ${cleLicence}\n`);
console.log('==============================================================');
console.log('Conservez cette clé : elle est requise sur le poste de l école');
console.log(`pour autoriser la mise à jour vers la version v${propre}.\n`);
