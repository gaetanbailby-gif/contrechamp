import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Étend app.json (source principale de la configuration).
 *
 * EXPO_BASE_URL : préfixe de chemin pour l'export web, par ex. « /parallax »
 * quand le site est servi par GitHub Pages sous https://<compte>.github.io/parallax/.
 * Laisser vide pour un service à la racine (développement, domaine dédié).
 * Le préfixe est aussi exposé au code sous process.env.EXPO_BASE_URL (utilisé par
 * src/data/content-loader.ts pour trouver <base>/content.json).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = (process.env.EXPO_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return {
    ...config,
    name: config.name ?? 'Parallax',
    slug: config.slug ?? 'parallax',
    experiments: {
      ...config.experiments,
      ...(baseUrl ? { baseUrl } : {}),
    },
  };
};
