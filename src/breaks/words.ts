import { t } from '../i18n';

/** Neutral on purpose: ad networks forbid asking a player to watch an ad. */
export const words = {
  get title() { return t('Ads between stops', 'Publicités entre les étapes'); },
  get question() { return t('Allow ads between stops?', 'Autoriser des pubs entre les étapes ?'); },
  get keepOff() { return t('Keep off', 'Refuser'); },
  get allow() { return t('Allow', 'Autoriser'); },
  get nowOn() { return t('Ads are on. You can change this in Settings.', 'Publicités activées. Modifiable dans les réglages.'); },
  get nowOff() { return t('Ads stay off. You can change this in Settings.', 'Publicités désactivées. Modifiable dans les réglages.'); },
  get offer() { return t('Ad break', 'Pause publicitaire'); },
  get notNow() { return t('Not now', 'Pas maintenant'); },
  get show() { return t('Show ad', 'Afficher'); },
  get loading() { return t('Loading…', 'Chargement…'); },
  get cancel() { return t('Cancel', 'Annuler'); },
  get none() { return t('No ad this time.', 'Pas de publicité cette fois.'); },
  get off() { return t('Off', 'Non'); },
  get on() { return t('On', 'Oui'); },
  get preview() { return t('Preview: pretend ads. Nothing is loaded or sent.', 'Aperçu : fausses publicités. Rien n’est chargé ni envoyé.'); },
  /** The package's pretend windows. Their words are fixed when each one opens. */
  pretend: {
    get consent() { return t('Test consent window. A certified consent platform will take its place.', 'Fenêtre de consentement de test. Une plateforme de consentement certifiée la remplacera.'); },
    get refuse() { return t('Refuse', 'Refuser'); },
    get accept() { return t('Accept', 'Accepter'); },
    get break() { return t('Test ad. Nothing was requested.', 'Publicité de test. Rien n’a été demandé.'); },
    get close() { return t('Close', 'Fermer'); },
  },
};
