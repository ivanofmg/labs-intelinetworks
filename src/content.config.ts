import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// One collection, with per-language subfolders: src/content/blog/en, src/content/blog/es
// Entry id looks like "en/why-a-separate-lab". The lang lives in frontmatter too,
// and `translationKey` pairs an EN post with its ES sibling.
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    lang: z.enum(['en', 'es']),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    tags: z.array(z.string()).default([]),
    translationKey: z.string(),
    series: z.string().optional(),
    part: z.number().optional(),
  }),
});

export const collections = { blog };
