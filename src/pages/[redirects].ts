import type { APIRoute, GetStaticPaths } from 'astro';
import { hubRedirects } from '../site/hubs';
import { pages } from '../site/songs';

/**
 * The redirects Cloudflare Pages serves, as its `_redirects` file. This route is the file's only source: the lines
 * below are the hand-kept ones, and a universe too small for a hub adds its own from the songbook. Astro skips page
 * files that start with an underscore, so the file name comes from the route parameter.
 */
const KEPT_REDIRECTS = ['/song/lullaby-game/ /song/lullaby-trigger/ 301'];

export const getStaticPaths = (() => [{ params: { redirects: '_redirects' } }]) satisfies GetStaticPaths;

export const GET: APIRoute = () => {
  const base = import.meta.env.BASE_URL;
  const lines = [...KEPT_REDIRECTS, ...hubRedirects(pages).map(({ from, to }) => `${base}${from} ${base}${to} 301`)];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
