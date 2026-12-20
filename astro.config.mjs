import { defineConfig } from 'astro/config';

// Blog lives on its own subdomain: labs.intelinetworks.com
export default defineConfig({
  site: 'https://labs.intelinetworks.com',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
});
