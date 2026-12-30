import type { UserRole } from '#shared/types/advisor/roles'
import { USERS_ROLES } from '#shared/types/advisor/roles'

/** Texte d’aide pour chaque rôle utilisateur (filtres, sélecteurs super admin, etc.). */
export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  [USERS_ROLES.EMPLOYEE]:
    'Compte talent : accès au parcours personnel et aux outils côté collaborateur.',
  [USERS_ROLES.ADVISOR]:
    'Accompagne les talents au quotidien et pilote les dossiers dans le cabinet.',
  [USERS_ROLES.EXPERT]: 'Intervient en expertise sur des dossiers ; accès conseiller ciblé.',
  [USERS_ROLES.ADMIN]: 'Gère les utilisateurs et les réglages de son organisation (cabinet).',
  [USERS_ROLES.SUPER_ADMIN]:
    'Administration globale de la plateforme (organisations, utilisateurs, supervision).',
} as const

/** Description de l’option « tous les rôles » dans un filtre. */
export const ROLE_FILTER_ALL_DESCRIPTION = 'Affiche tous les comptes sans filtrer par type de rôle.'

/**
 * Rôles qu’un super admin peut créer ou attribuer depuis le back-office :
 * jamais `super_admin` (#66, ne s’attribue pas depuis l’interface) ni
 * `employee` (#96 : un `User` candidat sans fiche `Employee` ne peut pas se
 * connecter — un candidat se crée par un conseiller ou par `/inscription`).
 */
export const SUPER_ADMIN_CREATABLE_ROLES = [
  USERS_ROLES.ADVISOR,
  USERS_ROLES.ADMIN,
  USERS_ROLES.EXPERT,
] as const satisfies readonly UserRole[]

export type SuperAdminCreatableRole = (typeof SUPER_ADMIN_CREATABLE_ROLES)[number]

/**
 * Équipe interne de l'organisation plateforme (#105) : rôles qu'un super admin
 * peut inviter et assigner comme expert d'un particulier. `advisor` est le rôle
 * cible (crée étapes et notes, ne voit que ses candidats) ; `expert` et `admin`
 * restent possibles. Jamais `employee` (#96) ni `super_admin` (#66).
 */
export const PLATFORM_TEAM_ROLES = [
  USERS_ROLES.ADVISOR,
  USERS_ROLES.EXPERT,
  USERS_ROLES.ADMIN,
] as const satisfies readonly UserRole[]

export type PlatformTeamRole = (typeof PLATFORM_TEAM_ROLES)[number]

/**
 * Rôles filtrables dans la liste Utilisateurs du super admin, dans l'ordre du menu. Jamais
 * `super_admin` (#229) : la liste écarte l'organisation plateforme, seule à en porter, donc
 * ce filtre ne donnait que des listes vides.
 */
export const USER_LIST_ROLE_FILTERS = [
  USERS_ROLES.EMPLOYEE,
  USERS_ROLES.ADVISOR,
  USERS_ROLES.EXPERT,
  USERS_ROLES.ADMIN,
] as const satisfies readonly UserRole[]

export type UserListRoleFilter = (typeof USER_LIST_ROLE_FILTERS)[number]
