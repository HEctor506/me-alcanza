export type NavegadorIntegrado = { app: string; android: boolean };

const APPS: [RegExp, string][] = [
  [/musical_ly|BytedanceWebview|TikTok|trill_/i, "TikTok"],
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i, "Facebook"],
  [/Snapchat/i, "Snapchat"],
  [/LinkedInApp/i, "LinkedIn"],
  [/\bLine\//i, "LINE"],
];

/**
 * Detecta el navegador interno de una app (TikTok, Instagram…). Google no deja iniciar sesión desde ahí
 * (error "disallowed_useragent"), así que hay que pedir que abran la página en Chrome o Safari.
 */
export function detectarNavegadorIntegrado(agente: string): NavegadorIntegrado | null {
  const android = /Android/i.test(agente);
  for (const [patron, app] of APPS) if (patron.test(agente)) return { app, android };
  // WebView genérico de Android: lo usan muchas apps para abrir enlaces.
  if (android && /; wv\)/.test(agente)) return { app: "otra app", android };
  return null;
}

/** En Android, un enlace que pide abrir la misma página en Chrome. */
export function enlaceAChrome(url: string): string {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`;
}
