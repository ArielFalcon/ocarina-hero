import type { APIRoute, GetStaticPaths } from 'astro';
import { hubRedirects, KEPT_REDIRECTS, redirectsFile } from '../site/hubs';
import { pages } from '../site/songs';

/**
 * The redirects Cloudflare Pages serves, as its `_redirects` file. This route is the file's only source: the hand-kept
 * ones (`KEPT_REDIRECTS`), then the address of every universe too small for a hub, from the songbook. Astro skips page
 * files that start with an underscore, so the file name comes from the route parameter (`REDIRECTS_FILE`).
 */
const REDIRECTS_FILE = '_redirects';

export const getStaticPaths = (() => [{ params: { redirects: REDIRECTS_FILE } }]) satisfies GetStaticPaths;

export const GET: APIRoute = () => new Response(redirectsFile([...KEPT_REDIRECTS, ...hubRedirects(pages)], import.meta.env.BASE_URL), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
