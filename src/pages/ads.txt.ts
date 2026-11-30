import type { APIRoute } from 'astro';
import { ADSENSE_CLIENT } from '../site/config';
import { adsTxt } from '../site/info-pages';

export const GET: APIRoute = () => new Response(adsTxt(ADSENSE_CLIENT), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
