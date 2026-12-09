import { defineConfig } from 'astro/config';

// Site statique, déployé sur Cloudflare Pages. Remplacer `site` par le domaine final.
export default defineConfig({
  site: 'https://exemple-boutique.fr',
  output: 'static',
  trailingSlash: 'never',
});
