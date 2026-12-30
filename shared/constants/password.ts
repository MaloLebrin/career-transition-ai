/**
 * Règle unique du mot de passe **créé ou changé** : inscriptions, activation, réinitialisation,
 * changement depuis le profil. Jamais appliquée à un mot de passe existant (connexion, mot de
 * passe actuel) : des comptes ont gardé un mot de passe de 6 ou 7 caractères.
 */
export const PASSWORD_MIN_LENGTH = 8

/** Borne technique, valable aussi pour un mot de passe existant. */
export const PASSWORD_MAX_LENGTH = 255

/** Indice sous le champ et texte du champ vide, là où l'on choisit un mot de passe. */
export const PASSWORD_HINT = `Au moins ${PASSWORD_MIN_LENGTH} caractères.`
export const PASSWORD_PLACEHOLDER = `Minimum ${PASSWORD_MIN_LENGTH} caractères`
