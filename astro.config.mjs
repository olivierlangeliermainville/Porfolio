import { defineConfig, fontProviders } from 'astro/config';
import vue from '@astrojs/vue';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
// Fully static site: the content lives in src/data/, there is nothing to fetch
export default defineConfig({
  // Change it to the real domain, it's used for the canonical and social image URLs
  site: 'https://example.com',
  integrations: [vue()],
  devToolbar: { enabled: false },
  // Downloaded at build time and self-hosted, rendered by <Font/> in UI/Head.astro
  // Space Mono only has 400 and 700: the 500 labels use the 400, the 600 buttons the 700
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Space Mono',
      cssVariable: '--font-space-mono',
      fallbacks: ['ui-monospace', 'monospace'],
      weights: [400, 700],
      styles: ['normal', 'italic']
    },
    // The display type (the very large titles), variable: every weight in one file
    {
      provider: fontProviders.google(),
      name: 'Geist',
      cssVariable: '--font-geist',
      fallbacks: ['ui-sans-serif', 'system-ui', 'sans-serif'],
      weights: ['100 900'],
      styles: ['normal']
    }
  ],
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundled at startup so Vite doesn't re-optimize mid-session
    optimizeDeps: { include: ['gsap', 'gsap/ScrollTrigger', 'gsap/EasePack', 'lenis'] }
  }
});
