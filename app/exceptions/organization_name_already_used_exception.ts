import DomainException from '#exceptions/domain_exception'

/** Nom d'organisation déjà pris ; `field` : champ du formulaire qui porte ce nom. */
export default class OrganizationNameAlreadyUsedException extends DomainException {
  constructor(options: { field?: string } = {}) {
    super('Une organisation avec ce nom existe déjà.', {
      status: 409,
      code: 'E_ORGANIZATION_NAME_ALREADY_USED',
      field: options.field ?? 'name',
    })
  }
}
