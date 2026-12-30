/** Nom et slug d'une organisation, tels que saisis (`#services/organization_identity_service`). */
export interface OrganizationIdentityInput {
  name?: string
  /** Absent ou vide : généré depuis le nom à la création, conservé à la modification. */
  slug?: string
}
