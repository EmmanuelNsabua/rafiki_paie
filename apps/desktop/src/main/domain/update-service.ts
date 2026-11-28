import { autoUpdater } from 'electron-updater';
import { app, BrowserWindow } from 'electron';
import log from 'electron-log/main';
import type { InfoMiseAJour } from '@rafiki/contrat';
import type { SauvegardeService } from './sauvegarde-service';
import { executerFermetureSansPerte } from '../ipc/fenetre-ipc';
import { estMiseAJourPayante, verifierCleLicence } from './licence-service';
import { ErreurMetier } from './erreurs';

export class UpdateService {
  private etatActuel: InfoMiseAJour = {
    statut: 'inactif',
    versionActuelle: typeof app?.getVersion === 'function' ? app.getVersion() : '0.1.0',
  };
  private sauvegardeService: SauvegardeService;
  private obtenirFenetre: () => BrowserWindow | null;
  private timerVerificationInitiale: NodeJS.Timeout | null = null;
  private licenceValideePourVersion: string | null = null;

  constructor(sauvegardeService: SauvegardeService, obtenirFenetre: () => BrowserWindow | null) {
    this.sauvegardeService = sauvegardeService;
    this.obtenirFenetre = obtenirFenetre;

    // Configuration stricte : téléchargement et installation contrôlés par licence SemVer
    try {
      autoUpdater.logger = log;
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = false;
      autoUpdater.allowPrerelease = false;
      this.enregistrerEcouteurs();
    } catch {
      // Ignorer si autoUpdater n'est pas initialisable dans l'environnement courant
    }
  }

  private emettreChangement(info: Partial<InfoMiseAJour>): void {
    this.etatActuel = { ...this.etatActuel, ...info };
    const win = this.obtenirFenetre();
    if (win && !win.isDestroyed()) {
      win.webContents.send('maj:changementEtat', this.etatActuel);
    }
  }

  private enregistrerEcouteurs(): void {
    autoUpdater.on('checking-for-update', () => {
      log.info('[UPDATE] Recherche de mise à jour en cours...');
      this.emettreChangement({ statut: 'verification' });
    });

    autoUpdater.on('update-available', (info) => {
      log.info(`[UPDATE] Mise à jour disponible : version ${info.version}`);
      const payante = estMiseAJourPayante(this.etatActuel.versionActuelle, info.version);

      if (!payante) {
        // Correctif (3e octet uniquement) : mise à jour gratuite et automatique
        this.licenceValideePourVersion = info.version;
        try {
          autoUpdater.autoInstallOnAppQuit = true;
        } catch {}

        this.emettreChangement({
          statut: 'disponible',
          versionDisponible: info.version,
          progression: 0,
          necessiteLicence: false,
          licenceValidee: true,
        });

        autoUpdater.downloadUpdate().catch((err: any) => {
          log.warn(`[UPDATE] Échec téléchargement correctif : ${err?.message}`);
        });
      } else if (this.licenceValideePourVersion === info.version) {
        // Licence déjà validée durant cette session pour cette version
        try {
          autoUpdater.autoInstallOnAppQuit = true;
        } catch {}
        this.emettreChangement({
          statut: 'disponible',
          versionDisponible: info.version,
          progression: 0,
          necessiteLicence: true,
          licenceValidee: true,
        });
      } else {
        // Mise à jour fonctionnelle ou majeure : blocage strict jusqu'à validation de la clé
        try {
          autoUpdater.autoInstallOnAppQuit = false;
        } catch {}
        log.info(
          `[UPDATE] Version ${info.version} bloquée : clé de licence obligatoire (maj/fonctionnalité).`
        );
        this.emettreChangement({
          statut: 'licence-requise',
          versionDisponible: info.version,
          progression: 0,
          necessiteLicence: true,
          licenceValidee: false,
        });
      }
    });

    autoUpdater.on('update-not-available', (info) => {
      log.info(`[UPDATE] Aucune mise à jour disponible (version actuelle : ${info.version})`);
      this.emettreChangement({
        statut: 'a-jour',
        versionDisponible: undefined,
        necessiteLicence: false,
        licenceValidee: false,
      });
    });

    autoUpdater.on('download-progress', (progressObj) => {
      this.emettreChangement({
        statut: 'telechargement',
        progression: Math.round(progressObj.percent),
      });
    });

    autoUpdater.on('update-downloaded', async (info) => {
      // Double sécurité : refuser l'état téléchargé si la licence manque pour une MAJ payante
      const payante = estMiseAJourPayante(this.etatActuel.versionActuelle, info.version);
      if (payante && this.licenceValideePourVersion !== info.version) {
        log.warn(
          `[UPDATE] Téléchargement détecté sans licence valide pour ${info.version}. Bloqué.`
        );
        try {
          autoUpdater.autoInstallOnAppQuit = false;
        } catch {}
        this.emettreChangement({
          statut: 'licence-requise',
          versionDisponible: info.version,
          progression: 0,
          necessiteLicence: true,
          licenceValidee: false,
        });
        return;
      }

      log.info(
        `[UPDATE] Mise à jour téléchargée avec succès (${info.version}). Sauvegarde préalable de la base...`
      );
      try {
        await this.sauvegardeService.creerSauvegardeAvantMaj(info.version);
      } catch (err: any) {
        log.warn(`[UPDATE] Impossible de créer la sauvegarde avant-maj : ${err?.message}`);
      }
      this.emettreChangement({
        statut: 'telecharge',
        versionDisponible: info.version,
        progression: 100,
      });
    });

    autoUpdater.on('error', (err) => {
      log.warn(`[UPDATE] Erreur lors de la mise à jour (silencieuse) : ${err?.message}`);
      this.emettreChangement({ statut: 'inactif', message: err?.message });
    });
  }

  /**
   * Valide cryptographiquement (Ed25519) la clé de licence saisie pour la version en attente,
   * puis déverrouille et lance le téléchargement de la mise à jour.
   */
  async validerLicenceEtTelecharger(cle: string): Promise<InfoMiseAJour> {
    const versionCible = this.etatActuel.versionDisponible;
    if (!versionCible) {
      throw new ErreurMetier(
        'AUCUNE_MAJ_DISPONIBLE',
        'Aucune mise à jour en attente de validation.'
      );
    }

    const estValide = verifierCleLicence(cle, versionCible);
    if (!estValide) {
      log.warn(
        `[UPDATE] Tentative de validation avec clé de licence invalide pour v${versionCible}`
      );
      throw new ErreurMetier(
        'LICENCE_INVALIDE',
        `Clé de licence invalide ou ne correspondant pas à la version v${versionCible}.`
      );
    }

    log.info(
      `[UPDATE] Clé de licence validée avec succès pour v${versionCible}. Téléchargement autorisé.`
    );
    this.licenceValideePourVersion = versionCible;
    try {
      autoUpdater.autoInstallOnAppQuit = true;
    } catch {}

    this.emettreChangement({
      statut: 'disponible',
      necessiteLicence: true,
      licenceValidee: true,
      progression: 0,
    });

    if (app?.isPackaged) {
      autoUpdater.downloadUpdate().catch((err: any) => {
        log.error(`[UPDATE] Échec lancement téléchargement après licence : ${err?.message}`);
        this.emettreChangement({ statut: 'erreur', message: err?.message });
      });
    }

    return this.etatActuel;
  }

  planifierVerificationInitiale(): void {
    if (!app?.isPackaged) {
      log.info('[UPDATE] Mode développement : vérification automatique des MAJ ignorée.');
      return;
    }

    // Vérification 12 secondes après le démarrage, en tâche de fond
    this.timerVerificationInitiale = setTimeout(() => {
      this.verifierMiseAJour().catch((err) => {
        log.warn(`[UPDATE] Échec vérification planifiée : ${err?.message}`);
      });
    }, 12000);
  }

  annulerPlanification(): void {
    if (this.timerVerificationInitiale) {
      clearTimeout(this.timerVerificationInitiale);
      this.timerVerificationInitiale = null;
    }
  }

  async verifierMiseAJour(): Promise<InfoMiseAJour> {
    if (!app?.isPackaged) {
      this.emettreChangement({
        statut: 'a-jour',
        message: 'Mises à jour actives uniquement dans l application empaquetée.',
      });
      return this.etatActuel;
    }

    try {
      await autoUpdater.checkForUpdates();
    } catch (err: any) {
      log.warn(`[UPDATE] Erreur lors de la vérification manuelle : ${err?.message}`);
      this.emettreChangement({ statut: 'erreur', message: err?.message });
    }
    return this.etatActuel;
  }

  async installerEtRedemarrer(): Promise<void> {
    const versionCible = this.etatActuel.versionDisponible;
    if (
      versionCible &&
      estMiseAJourPayante(this.etatActuel.versionActuelle, versionCible) &&
      this.licenceValideePourVersion !== versionCible
    ) {
      throw new ErreurMetier(
        'LICENCE_REQUISE',
        `Une clé de licence valide est obligatoire pour installer la version v${versionCible}.`
      );
    }

    log.info(
      '[UPDATE] Installation de la mise à jour demandée. Exécution de la fermeture sans perte...'
    );
    const win = this.obtenirFenetre();
    await executerFermetureSansPerte(win, false);
    autoUpdater.quitAndInstall();
  }

  obtenirEtat(): InfoMiseAJour {
    return this.etatActuel;
  }
}
