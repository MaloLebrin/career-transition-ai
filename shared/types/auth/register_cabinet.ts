/**
 * Entrée de `AuthService.register` : inscription publique d'un cabinet. Le rôle n'y figure pas, le
 * service impose `admin` ; la case CGU est validée en amont, le service horodate l'acceptation.
 */
export interface RegisterCabinetInput {
  email: string
  password: string
  name: string
  organizationName: string
}
