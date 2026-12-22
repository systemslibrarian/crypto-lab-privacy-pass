import { defineConfig } from 'vitest/config'
import { RFC9497_VECTOR_COUNT } from './src/kat/rfc9497.ts'
import { RFC9578_VECTOR_COUNT } from './src/kat/rfc9578.ts'
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide'
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit'

// The KAT counter on the page is measured here from the vector corpus the unit
// suite iterates, so adding or removing a vector moves the number the page shows.
// It used to be a sentence typed by hand, cross-checked only against itself.
export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'privacy-pass-python-kit.zip', prefix: 'privacy-pass-python-kit' }),
  ],
  base: '/crypto-lab-privacy-pass/',
  // `npm run dev` cannot pre-bundle this package, because it imports Python files as text.
  optimizeDeps: { exclude: ['crypto-lab-hidden-bit'] },
  define: {
    __RFC9497_VECTOR_COUNT__: JSON.stringify(RFC9497_VECTOR_COUNT),
    __RFC9578_VECTOR_COUNT__: JSON.stringify(RFC9578_VECTOR_COUNT),
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
})
