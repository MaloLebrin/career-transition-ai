import { middleware } from '#start/kernel'
import { throttleContactRequests } from '#start/limiter'
import router from '@adonisjs/core/services/router'

const ContactRequestsController = () => import('#controllers/contact_requests_controller')
const HealthChecksController = () => import('#controllers/health_checks_controller')
const RobotsController = () => import('#controllers/robots_controller')
const SitemapController = () => import('#controllers/sitemap_controller')

// Invités seulement : un utilisateur connecté est renvoyé vers `/dashboard`. L'accueil
// `/` en fait partie à dessein : l'adresse du site mène un connecté à son espace.
router
  .group(() => {
    router.on('/').renderInertia('home', {})
    router.on('/auth/login').renderInertia('Login', {})
    router.on('/auth/register').renderInertia('Register', {}).use(middleware.registrationOpen())
    router
      .on('/inscription')
      .renderInertia('RegisterCandidate', {})
      .use(middleware.registrationOpen({ kind: 'candidate' }))
  })
  .use([middleware.guest()])

// Hors du groupe `guest` (#224) : pages légales, contact et présentation se lisent
// aussi connecté (consentements du paiement, pied de page, menus). `silentAuth` expose
// l'utilisateur connecté aux props partagées (« Mon espace ») sans jamais refuser l'accès.
router
  .group(() => {
    router.on('/parcours').renderInertia('Journey', {})
    router.on('/methodologie').renderInertia('Methodology', {})
    router.on('/offre').renderInertia('Offer', {})
    router.on('/tarifs').renderInertia('Pricing', {})
    router.on('/cabinets').renderInertia('Cabinets', {})
    router.on('/cabinets/tarifs').renderInertia('CabinetPricing', {})
    router.on('/qui-sommes-nous').renderInertia('AboutUs', {})
    router.on('/contact').renderInertia('Contact', {})
    router.on('/mentions-legales').renderInertia('LegalNotice', {})
    router.on('/confidentialite').renderInertia('PrivacyPolicy', {})
    router.on('/securite').renderInertia('Security', {})
    router.on('/cgu').renderInertia('TermsOfService', {})
    router.on('/cgv').renderInertia('TermsOfSale', {})
  })
  .use([middleware.silentAuth()])

router.post('/contact-requests', [ContactRequestsController, 'store']).use(throttleContactRequests)
// Même compteur que le formulaire de contact : 3 envois par heure et par IP, tous formulaires confondus.
router
  .post('/contact-requests/waitlist', [ContactRequestsController, 'joinWaitlist'])
  .use(throttleContactRequests)

// Hors du groupe `guest` : l'offre particuliers est l'accueil `/` (le groupe `guest`
// y renvoie ensuite un utilisateur connecté vers `/dashboard`). L'ancienne URL,
// déjà partagée, reste valable.
router.get('/particuliers', ({ response }) => response.redirect().status(301).toPath('/'))

// Hors du groupe `guest` : sondé sans session par Docker, deploy.sh, UptimeRobot…
router.get('/health', [HealthChecksController])

// Hors du groupe `guest` : un robot n'a pas de session, et le fichier ne doit
// jamais rediriger. Pas de `public/robots.txt` : il ne suivrait pas SEO_INDEXING.
router.get('/robots.txt', [RobotsController])

// Hors du groupe `guest`, comme `robots.txt` : lu par les robots, sans session.
router.get('/sitemap.xml', [SitemapController])
