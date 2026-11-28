import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';

const rootDir = process.cwd();
const srcLogoApp = path.join(rootDir, 'apps/web/public/logo-rafiki.jpg');
const srcLogoLogs = path.join(rootDir, 'apps/desktop/build/logs-source.jpg');
const outDir = path.join(rootDir, 'apps/desktop/build');
const outIco = path.join(outDir, 'icon.ico');
const outPng = path.join(outDir, 'icon.png');
const outLogsIco = path.join(outDir, 'logs-icon.ico');
const outLogsPng = path.join(outDir, 'logs-icon.png');

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

function construireIcoDepuisPng(png256) {
  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0);
  icoHeader.writeUInt16LE(1, 2);
  icoHeader.writeUInt16LE(1, 4);

  const iconDirEntry = Buffer.alloc(16);
  iconDirEntry.writeUInt8(0, 0); // 256px
  iconDirEntry.writeUInt8(0, 1); // 256px
  iconDirEntry.writeUInt8(0, 2);
  iconDirEntry.writeUInt8(0, 3);
  iconDirEntry.writeUInt16LE(1, 4);
  iconDirEntry.writeUInt16LE(32, 6);
  iconDirEntry.writeUInt32LE(png256.length, 8);
  iconDirEntry.writeUInt32LE(22, 12);

  return Buffer.concat([icoHeader, iconDirEntry, png256]);
}

async function genererIcones() {
  // 1. Icône principale de l'application (Logo École RAFIKI sur fond blanc carré)
  const pngApp = await sharp(srcLogoApp)
    .resize(256, 256, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .png()
    .toBuffer();

  const icoApp = construireIcoDepuisPng(pngApp);
  fs.writeFileSync(outIco, icoApp);
  fs.writeFileSync(outPng, pngApp);

  console.log(`[ICÔNE APP] Fichiers générés avec succès :`);
  console.log(` - ${outIco} (${icoApp.length} octets, 256x256)`);
  console.log(` - ${outPng} (${pngApp.length} octets, 256x256)`);

  // 2. Icône de la Fiche Journal des Logs (Settings icon)
  if (fs.existsSync(srcLogoLogs)) {
    const pngLogs = await sharp(srcLogoLogs)
      .resize(256, 256, {
        fit: 'contain',
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .png()
      .toBuffer();

    const icoLogs = construireIcoDepuisPng(pngLogs);
    fs.writeFileSync(outLogsIco, icoLogs);
    fs.writeFileSync(outLogsPng, pngLogs);

    console.log(`[ICÔNE LOGS] Fichiers générés avec succès :`);
    console.log(` - ${outLogsIco} (${icoLogs.length} octets, 256x256)`);
    console.log(` - ${outLogsPng} (${pngLogs.length} octets, 256x256)`);
  }
}

genererIcones().catch((err) => {
  console.error('[ICÔNE] Erreur lors de la génération :', err);
  process.exit(1);
});
