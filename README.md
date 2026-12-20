# InteliNetworks Labs

Blog técnico bilingüe (EN/ES) para **labs.intelinetworks.com**. Apuntes de detección y purple team, con el lenguaje visual de intelinetworks.com (fondo oscuro, acento turquesa, etiquetas monoespaciadas).

Hecho con [Astro](https://astro.build) (sitio 100 % estático). Se escribe en Markdown y se publica en Cloudflare Pages.

---

## Regla de contenido (no negociable)

Nada de un entorno real de cliente o de empleador: ni IP, ni nombres de equipos, ni capturas con algo real. Todo se reconstruye en un laboratorio aislado con empresa ficticia y datos sintéticos. Si no se puede reproducir desde cero, no se publica. Lo ofensivo vive en el lab privado; aquí solo sale la detección.

---

## Trabajar en local

Requiere Node 18.20+, 20.3+ o 22+ (aquí probado con Node 24).

```bash
npm install        # una sola vez
npm run dev        # vista previa en http://localhost:4321
npm run build      # genera el sitio en dist/
npm run preview    # sirve lo generado en dist/
```

## Cómo añadir un post

Cada post es **dos archivos** (uno por idioma) que se enlazan con el mismo `translationKey`:

```
src/content/blog/en/mi-post.md
src/content/blog/es/mi-post.md
```

Frontmatter de cada archivo:

```yaml
---
title: "Título del post"
description: "Resumen de una o dos frases (se usa en la lista y en meta)."
lang: "en"            # "en" o "es" — debe coincidir con la carpeta
pubDate: 2026-12-20   # AAAA-MM-DD
translationKey: "mi-post"   # IGUAL en las dos versiones; enlaza EN↔ES
series: "Field Notes"       # opcional
part: 2                     # opcional (número de la serie)
tags: ["detection", "wazuh"]
draft: false          # true = no se publica en producción
---
```

El cuerpo es Markdown normal. Para un recuadro destacado:

```html
<div class="callout">Texto del recuadro.</div>
```

La URL sale del nombre del archivo: `src/content/blog/en/mi-post.md` → `/en/blog/mi-post`.

---

## Publicar en Netlify

El sitio es estático; Netlify detecta Astro y además incluimos `netlify.toml` (build `npm run build`, salida `dist`, Node 22). El archivo `public/_headers` también lo respeta Netlify.

### Opción A — conectando un repositorio Git (recomendada)

1. Sube esta carpeta a un repositorio (GitHub/GitLab).
2. En Netlify: **Add new project → Import an existing project** y elige el repo.
3. Netlify lee `netlify.toml`, así que los ajustes ya vienen puestos (build `npm run build`, publish `dist`). Deploy.
4. Te da una URL `*.netlify.app` para revisar.
5. Subdominio: proyecto en Netlify → **Domain management → Add a domain** → `labs.intelinetworks.com`. Netlify te dará un destino CNAME (del tipo `tu-sitio.netlify.app`). Como el DNS está en **Cloudflare**, crea ahí un registro **CNAME** `labs` → ese destino (ponlo como *DNS only* / nube gris la primera vez, para que Netlify emita el certificado). En **Namecheap no tocas nada**.

A partir de ahí, cada `git push` publica una nueva versión.

### Opción B — sin Git (subida manual)

```bash
npm run build
npx netlify deploy --prod --dir dist
```

(o arrastra la carpeta `dist/` en el panel de Netlify: **Add new project → Deploy manually**). El subdominio se conecta igual que en el paso 5 de la Opción A.

---

## Estructura

```
labs-intelinetworks/
├── astro.config.mjs
├── src/
│   ├── content.config.ts          # esquema de los posts
│   ├── styles/global.css          # tokens de marca (colores, tipografía)
│   ├── components/ (Header, Footer)
│   ├── layouts/Base.astro
│   ├── pages/
│   │   ├── index.astro            # raíz → /en/
│   │   └── [lang]/
│   │       ├── index.astro        # lista por idioma
│   │       └── blog/[slug].astro  # artículo
│   └── content/blog/{en,es}/      # los posts
└── public/
    ├── favicon.svg
    └── _headers                   # cabeceras de seguridad (Cloudflare Pages)
```

El color, la tipografía y el espaciado viven en `src/styles/global.css`. Cambiar la marca = editar los `--tokens` del principio.
