import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Feed, type FeedJump } from '@/components/feed';
import { EmptyState } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { buildFeed, dailySeed } from '@/neutrality';
import { useSettings } from '@/state/SettingsProvider';
import { colors, HIT, space, type } from '@/theme/tokens';

function firstParam(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() !== '' ? s : undefined;
}

/**
 * Fil : le pager vertical des questions. Paramètres facultatifs
 * `?topic=<id>&candidate=<id>` pour ouvrir le fil à une question / un candidat
 * (ils sont consommés puis retirés de l'URL, pour pouvoir re-sauter au même
 * endroit plus tard).
 */
export default function FilScreen() {
  const { content, status, source, reload } = useContent();
  const { settings, ready, update } = useSettings();
  const params = useLocalSearchParams<{ topic?: string; candidate?: string }>();
  const insets = useSafeAreaInsets();
  const [seed] = useState(() => dailySeed());

  const { topicOrder, themeFilter, showEmptyPositions } = settings;
  const feed = useMemo(
    () => buildFeed(content, { order: topicOrder, seed, themeFilter, showEmptyPositions }),
    [content, topicOrder, seed, themeFilter, showEmptyPositions],
  );

  // --- Saut demandé par les paramètres de route ----------------------------
  const topicParam = firstParam(params.topic);
  const candidateParam = firstParam(params.candidate);
  const paramKey = topicParam || candidateParam ? `${topicParam ?? ''}|${candidateParam ?? ''}` : null;
  const [lastParamKey, setLastParamKey] = useState<string | null>(null);
  const [jump, setJump] = useState<FeedJump | null>(null);
  // Dernière position affichée : conservée si le fil est reconstruit (réglages modifiés).
  const [position, setPosition] = useState<{ topicId?: string; candidateId?: string } | null>(null);
  if (paramKey !== lastParamKey) {
    setLastParamKey(paramKey);
    if (paramKey) {
      setJump({ topicId: topicParam, candidateId: candidateParam, nonce: (jump?.nonce ?? 0) + 1 });
      setPosition((p) => ({ topicId: topicParam ?? p?.topicId, candidateId: candidateParam }));
    }
  }
  // Paramètres consommés : retirés de l'URL (une fois le navigateur monté et le fil affiché).
  const canClearParams = status !== 'loading' && ready;
  useEffect(() => {
    if (!paramKey || !canClearParams) return;
    const t = setTimeout(() => {
      try {
        router.setParams({ topic: undefined, candidate: undefined });
      } catch {
        // Navigation pas encore prête : les paramètres restent dans l'URL, sans conséquence.
      }
    }, 0);
    return () => clearTimeout(t);
  }, [paramKey, canClearParams]);

  const onPositionChange = useCallback((topicId: string, candidateId: string) => {
    setPosition((p) => (p && p.topicId === topicId && p.candidateId === candidateId ? p : { topicId, candidateId }));
  }, []);
  const feedKey = useMemo(() => feed.map((t) => `${t.topic.id}:${t.slides.length}`).join(','), [feed]);

  const demo = status !== 'loading' && content.meta.demo;
  const stale = status === 'ready' && source === 'cache';
  const hasBanner = demo || stale;
  // iOS (onglets natifs) : la zone sûre basse de l'écran inclut la barre d'onglets.
  const bottomPad = Platform.OS === 'ios' ? insets.bottom : 0;

  let body: ReactNode;
  if (status === 'loading' || !ready) {
    body = (
      <View style={styles.center} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.text} />
        <Text style={styles.loadingText}>Chargement du contenu…</Text>
      </View>
    );
  } else if (status === 'error') {
    body = (
      <EmptyState
        style={styles.center}
        icon="cloud-offline-outline"
        title="Contenu indisponible"
        message="Le contenu n’a pas pu être chargé. Vérifiez la connexion ou l’adresse des données dans les réglages."
        actionLabel="Réessayer"
        onAction={() => void reload()}
      />
    );
  } else if (feed.length === 0) {
    body =
      themeFilter.length > 0 ? (
        <EmptyState
          style={styles.center}
          icon="funnel-outline"
          title="Aucune question pour ces thèmes"
          message="Les thèmes sélectionnés ne contiennent pas encore de question illustrée par un extrait."
          actionLabel="Afficher tous les thèmes"
          onAction={() => update({ themeFilter: [] })}
        />
      ) : (
        <EmptyState
          style={styles.center}
          icon="albums-outline"
          title="Aucune question pour le moment"
          message="Le contenu ne contient encore aucune question illustrée par un extrait."
          actionLabel="Recharger"
          onAction={() => void reload()}
        />
      );
  } else {
    body = (
      <Feed
        key={feedKey}
        feed={feed}
        topInset={hasBanner ? 0 : insets.top}
        autoplay={settings.autoplay}
        autoAdvance={settings.autoAdvance}
        initialTopicId={position?.topicId}
        initialCandidateId={position?.candidateId}
        jump={jump}
        showOnboarding={!settings.onboardingDone}
        onOnboardingDone={() => update({ onboardingDone: true })}
        onPositionChange={onPositionChange}
      />
    );
  }

  return (
    <View style={[styles.root, { paddingBottom: bottomPad }]}>
      {hasBanner ? (
        <View style={[styles.banners, { paddingTop: insets.top }]}>
          {demo ? (
            <Pressable
              onPress={() => router.push('/reglages')}
              accessibilityRole="button"
              accessibilityLabel="Démo, candidats fictifs. Le contenu réel s’active via le pipeline. Ouvrir les réglages."
              style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
            >
              <View style={styles.signalDot} />
              <Text style={styles.bannerText} numberOfLines={2}>
                <Text style={styles.bannerStrong}>Démo — candidats fictifs.</Text> Le contenu réel s’active via le
                pipeline : voir Réglages.
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
            </Pressable>
          ) : null}
          {stale ? (
            <Pressable
              onPress={() => void reload()}
              accessibilityRole="button"
              accessibilityLabel="Données non actualisées : dernière version enregistrée affichée. Réessayer."
              style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
            >
              <Ionicons name="cloud-offline-outline" size={16} color={colors.textDim} />
              <Text style={styles.bannerText} numberOfLines={2}>
                Données non actualisées : dernière version enregistrée affichée.
              </Text>
              <Text style={styles.bannerAction}>Réessayer</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.body}>{body}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
  loadingText: { ...type.callout, color: colors.textDim },
  banners: { backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  banner: {
    minHeight: HIT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  pressed: { opacity: 0.7 },
  signalDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.signal },
  bannerText: { ...type.caption, color: colors.textDim, flex: 1 },
  bannerStrong: { color: colors.signal, fontWeight: '700' },
  bannerAction: { ...type.caption, color: colors.text, fontWeight: '700' },
});
