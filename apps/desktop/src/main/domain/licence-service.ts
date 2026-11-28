import * as crypto from 'crypto';

/**
 * Clé publique Ed25519 officielle pour vérifier l'authenticité des clés de licence
 * émises par le mainteneur. La clé privée correspondante ne figure jamais dans le dépôt.
 */
export const CLE_PUBLIQUE_LICENCE_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAELmRo9RoVqY6nnihHgBbj0P/56S+iSHg89RbSnCwc0g=
-----END PUBLIC KEY-----`;

export interface VersionSemver {
  majeur: number;
  fonctionnalite: number;
  correctif: number;
  normalisee: string;
}

/**
 * Parse une chaîne de version (ex: "0.2.0", "v0.2.0") en 3 composantes numériques.
 */
export function parserVersionSemver(version: string): VersionSemver | null {
  const propre = String(version || '')
    .trim()
    .replace(/^v/i, '');
  const match = propre.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
  if (!match) return null;

  const majeur = Number(match[1]);
  const fonctionnalite = Number(match[2]);
  const correctif = Number(match[3]);

  return {
    majeur,
    fonctionnalite,
    correctif,
    normalisee: `${majeur}.${fonctionnalite}.${correctif}`,
  };
}

/**
 * Détermine si le passage de `versionActuelle` à `versionCible` constitue une mise à jour
 * majeure (1er octet) ou de fonctionnalité (2e octet) nécessitant une clé de licence.
 * Les mises à jour de correctif (3e octet uniquement) restent gratuites et automatiques.
 */
export function estMiseAJourPayante(versionActuelle: string, versionCible: string): boolean {
  const vAct = parserVersionSemver(versionActuelle);
  const vCib = parserVersionSemver(versionCible);

  // Par sécurité : si une version est illisible, on exige une licence
  if (!vAct || !vCib) {
    return true;
  }

  if (vCib.majeur > vAct.majeur) {
    return true;
  }
  if (vCib.majeur === vAct.majeur && vCib.fonctionnalite > vAct.fonctionnalite) {
    return true;
  }

  // Seul le 3e octet (correctif) a changé (ou version identique) => gratuit
  return false;
}

/**
 * Vérifie cryptographiquement (Ed25519) qu'une clé de licence est valide pour la version cible.
 * Format attendu : RAFIKI-<X.Y.Z>-<SIGNATURE_BASE64URL>
 */
export function verifierCleLicence(
  cle: string,
  versionCible: string,
  clePubliquePem: string = CLE_PUBLIQUE_LICENCE_PEM
): boolean {
  if (!cle || typeof cle !== 'string') return false;

  const vCib = parserVersionSemver(versionCible);
  if (!vCib) return false;

  const clePropre = cle.trim();
  const prefixeAttendu = `RAFIKI-${vCib.normalisee}-`;
  if (!clePropre.startsWith(prefixeAttendu)) {
    return false;
  }

  const signatureB64Url = clePropre.slice(prefixeAttendu.length);
  if (!signatureB64Url || signatureB64Url.length < 40) {
    return false;
  }

  try {
    const signature = Buffer.from(signatureB64Url, 'base64url');
    const chargeUtile = Buffer.from(`RAFIKI-PAIE:v${vCib.normalisee}`, 'utf8');
    return crypto.verify(null, chargeUtile, clePubliquePem, signature);
  } catch {
    return false;
  }
}
