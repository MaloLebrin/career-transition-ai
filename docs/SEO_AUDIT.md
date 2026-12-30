# Audit SEO

Audit du 2026-10-04 (technique, contenu, conformité, en vue de la vente aux cabinets), état revu
dans le code le 2026-12-30.

**Verdict.** Le site est rendu côté serveur et l'équipement de base est en place (meta par page,
sitemap, canonical, `robots.txt`). Il reste volontairement `noindex` partout. Avant d'ouvrir
l'indexation, il manque surtout les mentions légales et des polices servies par le site.

## 1. Technique

| Sujet                       | État                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Indexation                  | `SEO_INDEXING=false` par défaut (`config/seo.ts`) : meta `noindex, nofollow` et `robots.txt` `Disallow: /`. À passer à `true` sur le domaine final, une fois le P0 clos. |
| `robots.txt` une fois actif | `Allow: /`, `Disallow` de `/auth`, `/dashboard`, `/onboarding` et `/inscription`, ligne `Sitemap:` (`app/utils/seo.ts`).                                                 |
| Espaces privés              | `X-Robots-Tag: noindex` sur ces quatre préfixes, quel que soit le flag (`security_headers_middleware.ts`).                                                               |
| `sitemap.xml`               | 14 pages publiques (`SITEMAP_PATHS`). Une nouvelle page publique s'y ajoute.                                                                                             |
| Canonical                   | Absolu, dérivé de `APP_URL` ; un slash final est redirigé en 301.                                                                                                        |
| Titres et descriptions      | Propres à chaque page publique (`PageSeo`), avec des descriptions distinctes pour les pages cabinet.                                                                     |
| Open Graph, Twitter         | Présents par page, **sans image** (`twitter:card` = `summary`).                                                                                                          |
| JSON-LD                     | Absent. Candidats : Organization, WebSite, Offer et FAQPage (`/tarifs`, `/cabinets/tarifs`).                                                                             |
| Rendu serveur               | Actif (`config/inertia.ts`, `inertia/ssr.tsx`).                                                                                                                          |
| Cache des assets            | `config/static.ts` sans `maxAge` ni `immutable`, aucune règle dans `deploy/Caddyfile`.                                                                                   |
| Compression                 | Faite par le proxy (`encode zstd gzip`), pas par l'application.                                                                                                          |
| Redirections                | `/particuliers` → `/` (301). Pas de www → domaine nu dans le dépôt.                                                                                                      |
| Polices                     | Nunito chargée depuis Google Fonts, feuille bloquante (`inertia_layout.edge`) : coût d'affichage et adresse IP des visiteurs transmise à Google (point RGPD).            |
| Manifest                    | Nom et icônes 192/512 corrects ; pas de `start_url` ni d'icône maskable, `theme_color` différent de celui du layout.                                                     |
| Images                      | Pas d'image de contenu ; `inertia/assets/images/logo.png` (839 Ko) inutilisé.                                                                                            |
| Mesure                      | Aucun outil d'audience ; Search Console par balise (`GOOGLE_SITE_VERIFICATION`) ; la CSP interdit tout script tiers.                                                     |

## 2. Contenu

- Positionnement : l'accueil `/` s'adresse aux particuliers ; l'offre cabinet est sur `/cabinets`,
  `/cabinets/tarifs`, `/offre` et `/methodologie`, trois pages aux contenus proches.
- « Outplacement » figure dans les descriptions des pages cabinet et sur `/qui-sommes-nous` ;
  « reconversion » et « CPF » n'apparaissent nulle part.
- Aucun lien externe ni source n'étaye le cadre scientifique.
- « Huit exercices » est écrit en dur à plusieurs endroits (`HeroSection.tsx`,
  `CabinetLandingPage.tsx`, `marketing.ts`) : à mettre à jour si le catalogue change.
- Les titres de colonnes du pied de page sont des `<h2>`, présents sur chaque page.
- Pages absentes : FAQ dédiée, cas clients, blog, pages par type de cabinet, une page par exercice
  (hors périmètre pour l'instant, décision #76).
- Tant que `B2C_REGISTRATION_ENABLED` est faux, l'accueil propose « Être prévenu de l'ouverture ».

## 3. Légal et confiance (bloquant pour la vente B2B)

- Mentions légales : tous les champs sont `[à compléter]` (`LegalNoticePage.tsx`).
- CGV : SIREN, adresse, médiateur de la consommation en placeholder (`shared/constants/legal.ts`) ;
  CGU « à valider par un conseil juridique ».
- Le terme « bilan de compétences » est encadré (CPF, Qualiopi, L6313-4) : usage à faire valider.
- Preuves de confiance : l'équipe est présentée sur `/qui-sommes-nous`, mais aucun témoignage ni
  logo client ; la FAQ des tarifs cabinet évoque une « période d'essai » non définie.
- Cookies : pas de bandeau, acceptable tant qu'aucun traceur n'est posé (`RGPD.md`). À rouvrir dès
  l'ajout d'un outil de mesure (`legal.ts`, `RGPD.md`).

## 4. Plan de correctifs

Livré le 2026-10-04 (`changelog/2026-10-04-1200-seo-p0-indexation.md`) : meta par page, sitemap et
`robots.txt`, `X-Robots-Tag` des espaces privés, canonical et slash final.

**P0 — avant d'ouvrir l'indexation**

1. Compléter les mentions légales et `SELLER_IDENTITY` (données à fournir), valider CGU et CGV.
2. Héberger les polices sur le site et adapter la CSP.
3. Passer `SEO_INDEXING=true` sur le domaine final.

**P1 — référencement des pages cabinet**

4. JSON-LD (Organization, WebSite, Offer, FAQPage).
5. Cache long des assets, redirection www → domaine nu.
6. Image Open Graph 1200×630, `start_url` et icône maskable du manifest.
7. Titres retravaillés avec les mots-clés cibles ; dédoublonnage des pages cabinet.

**P2 — croissance et mesure**

8. Mesure d'audience sans cookie, Search Console, Lighthouse en CI.
9. FAQ, cas clients, blog, pages par exercice, témoignages, références scientifiques.
