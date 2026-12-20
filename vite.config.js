import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const DEFAULT_SITE_URL = 'https://spenfel-digital-systems.vercel.app'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const siteUrl = String(env.VITE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '') || DEFAULT_SITE_URL

  return {
    plugins: [
      react(),
      {
        name: 'seo-site-url',
        transformIndexHtml(html) {
          return html.replaceAll(DEFAULT_SITE_URL, siteUrl)
        },
      },
    ],
  }
})
