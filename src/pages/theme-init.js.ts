import type { APIRoute } from 'astro';
import { themeInitScript } from '../ui/platforms';
import { supporterAdsGate } from '../site/ads';

export const GET: APIRoute = () => new Response(themeInitScript() + supporterAdsGate(), { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
