// Racine HTML du web pour les sorties "static" / "server" d'expo-router.
// https://docs.expo.dev/router/reference/static-rendering/#root-html
//
// IMPORTANT : l'app est exportée en sortie "single" (SPA pour GitHub Pages,
// app.json > web.output). Dans ce mode, Expo n'utilise PAS ce fichier mais le
// modèle public/index.html, qui contient les mêmes balises : garder les deux alignés.
//
// Ce fichier ne s'exécute qu'au rendu statique, dans Node.js (pas de DOM).

import type { ReactNode } from 'react';
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

const BG = '#0A0A0C';

/** Préfixe de chemin de l'export (EXPO_BASE_URL, ex. « /contrechamp »), sans barre finale. */
const BASE_URL = (process.env.EXPO_BASE_URL ?? '').replace(/\/+$/, '');

const GLOBAL_CSS = `
html, body { height: 100%; background-color: ${BG}; color: #F5F5F7; overscroll-behavior: none; }
body { margin: 0; -webkit-tap-highlight-color: transparent; -webkit-text-size-adjust: 100%; }
`;

export default function Root({ children }: { children: ReactNode }) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    <html lang="fr" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content={BG} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Contrechamp" />
        <meta name="format-detection" content="telephone=no" />
        <link rel="manifest" href={`${BASE_URL}/manifest.json`} />
        <link rel="apple-touch-icon" href={`${BASE_URL}/icons/apple-touch-icon.png`} />

        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />

        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
