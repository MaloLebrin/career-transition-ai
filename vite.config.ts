import inertia from '@adonisjs/inertia/vite'
import adonisjs from '@adonisjs/vite/client'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    inertia({ ssr: { enabled: true, entrypoint: 'inertia/ssr.tsx' } }),
    react(),
    tailwindcss(),
    adonisjs({ entrypoints: ['inertia/app.tsx'], reload: ['resources/views/**/*.edge'] }),
  ],
  optimizeDeps: {
    include: ['@headlessui/react'],
    // Dev : analyser toutes les pages au démarrage. Sans cela, Vite découvre des
    // dépendances au fil des visites, les ré-optimise et recharge les pages
    // ouvertes (formulaires perdus, tests E2E interrompus).
    entries: ['inertia/app.tsx', 'inertia/pages/**/*.tsx'],
  },
  ssr: {
    noExternal: ['@headlessui/react'],
  },
  server: {
    // `tmp/` reçoit les rapports, traces et captures Playwright (docs/E2E.md) :
    // leurs fichiers .html déclencheraient un rechargement complet des pages
    // ouvertes par les tests.
    watch: { ignored: ['**/tmp/**'] },
  },

  /**
   * Define aliases for importing modules from
   * your frontend code
   */
  resolve: {
    alias: {
      '~/': `${import.meta.dirname}/inertia/`,
    },
  },
})
