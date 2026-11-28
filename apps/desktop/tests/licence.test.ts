import { describe, it, expect } from 'vitest';
import * as crypto from 'crypto';
import {
  parserVersionSemver,
  estMiseAJourPayante,
  verifierCleLicence,
} from '../src/main/domain/licence-service';

describe('LicenceService (SemVer & Signature Ed25519)', () => {
  it('distingue correctement les correctifs gratuits des mises à jour fonctionnelles ou majeures', () => {
    // Correctif (3e octet uniquement) => gratuit
    expect(estMiseAJourPayante('0.1.6', '0.1.7')).toBe(false);
    expect(estMiseAJourPayante('v1.2.0', 'v1.2.5')).toBe(false);

    // Fonctionnalité (2e octet) => licence obligatoire
    expect(estMiseAJourPayante('0.1.6', '0.2.0')).toBe(true);
    expect(estMiseAJourPayante('0.1.6', '0.2.1')).toBe(true);

    // Majeure (1er octet) => licence obligatoire
    expect(estMiseAJourPayante('0.1.6', '1.0.0')).toBe(true);
    expect(estMiseAJourPayante('1.0.0', '2.0.0')).toBe(true);
  });

  it('parse correctement les versions SemVer avec ou sans préfixe v', () => {
    expect(parserVersionSemver('v0.2.0')).toEqual({
      majeur: 0,
      fonctionnalite: 2,
      correctif: 0,
      normalisee: '0.2.0',
    });
    expect(parserVersionSemver('invalide')).toBeNull();
  });

  it('valide une clé signée Ed25519 pour la version exacte et rejette toute falsification ou autre version', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const charge = Buffer.from('RAFIKI-PAIE:v0.2.0', 'utf8');
    const sig = crypto.sign(null, charge, privateKey);
    const cleValide = `RAFIKI-0.2.0-${sig.toString('base64url')}`;

    // Valide pour v0.2.0
    expect(verifierCleLicence(cleValide, '0.2.0', publicKey)).toBe(true);
    expect(verifierCleLicence(cleValide, 'v0.2.0', publicKey)).toBe(true);

    // Refusée pour une autre version (impossible de réutiliser pour 0.3.0 ou 1.0.0)
    expect(verifierCleLicence(cleValide, '0.3.0', publicKey)).toBe(false);
    expect(verifierCleLicence(cleValide, '1.0.0', publicKey)).toBe(false);

    // Refusée si la signature est altérée
    const cleFalsifiee = cleValide.slice(0, -2) + 'XX';
    expect(verifierCleLicence(cleFalsifiee, '0.2.0', publicKey)).toBe(false);
  });
});
