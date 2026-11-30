import inertia from '@adonisjs/inertia/vite'
import adonisjs from '@adonisjs/vite/client'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // Cache de pré-bundling distinct par usage (ex. `node_modules/.vite-e2e` pour le
  // serveur E2E, tests/e2e/env.ts) : deux process Vite qui partagent le même
  // cache se le corrompent (pages servies sans leurs modules, non hydratées).
  cacheDir: process.env.VITE_CACHE_DIR || undefined,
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
