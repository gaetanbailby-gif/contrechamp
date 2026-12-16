import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { IconButton } from '@/components/ui';
import type { FeedTopic } from '@/neutrality';
import { colors, space } from '@/theme/tokens';

import { feedColumnWidth } from './layout';
import { Onboarding } from './Onboarding';
import { TopicRow } from './TopicRow';

const SETTLE_MS = 140;
const IS_WEB = Platform.OS === 'web';

/** Demande de saut vers une question / un candidat (nonce croissant = nouvelle demande). */
export interface FeedJump {
  topicId?: string;
  candidateId?: string;
  nonce: number;
}

export interface FeedProps {
  feed: FeedTopic[];
  /** Zone sûre en haut des slides (barre d'état), 0 si un bandeau la couvre déjà. */
  topInset: number;
  /** Réglage « lecture automatique ». */
  autoplay: boolean;
  /** Réglage « avance automatique ». */
  autoAdvance: boolean;
  /** Position de départ (à défaut : celle du saut `jump` présent au montage). */
  initialTopicId?: string;
  initialCandidateId?: string;
  jump?: FeedJump | null;
  showOnboarding: boolean;
  onOnboardingDone(): void;
  /** Appelé quand la question / le candidat affichés changent. */
  onPositionChange?(topicId: string, candidateId: string): void;
}

function topicIndexOf(feed: FeedTopic[], topicId: string | undefined): number {
  if (!topicId) return -1;
  return feed.findIndex((t) => t.topic.id === topicId);
}

function slideIndexOf(topic: FeedTopic | undefined, candidateId: string | undefined): number {
  if (!topic || !candidateId) return -1;
  return topic.slides.findIndex((s) => s.candidate.id === candidateId);
}

function clampIndex(i: number, length: number): number {
  return Math.max(0, Math.min(length - 1, i));
}

function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * Le fil : pager vertical (une page = une question) de pagers horizontaux
 * (un slide par candidat). Un seul lecteur actif : le slide visible de la
 * question visible ; il est mis en pause pendant tout défilement, quand
 * l'écran perd le focus ou quand l'app passe en arrière-plan. L'ordre des
 * questions et des candidats vient tel quel de buildFeed : aucune donnée
 * d'usage (avis, temps passé…) n'intervient ici.
 */
export function Feed({
  feed,
  topInset,
  autoplay,
  autoAdvance,
  initialTopicId,
  initialCandidateId,
  jump,
  showOnboarding,
  onOnboardingDone,
  onPositionChange,
}: FeedProps) {
  const isFocused = useIsFocused();
  const appActive = useAppActive();
  const [size, setSize] = useState({ width: 0, height: 0 });

  const [init] = useState(() => {
    const topicId = initialTopicId ?? jump?.topicId;
    const candidateId = initialCandidateId ?? jump?.candidateId;
    const topicIndex = Math.max(0, topicIndexOf(feed, topicId));
    const slides: Record<string, number> = {};
    const target = feed[topicIndex];
    const slide = slideIndexOf(target, candidateId);
    if (target && slide > 0) slides[target.topic.id] = slide;
    return { topicIndex, slides, nonce: jump?.nonce ?? 0 };
  });

  const [activeTopic, setActiveTopic] = useState(init.topicIndex);
  const [slideMemory, setSlideMemory] = useState<Record<string, number>>(init.slides);
  const [vScrolling, setVScrolling] = useState(false);
  const [hScrolling, setHScrolling] = useState(false);
  const [pauseState, setPauseState] = useState<{ key: string; paused: boolean } | null>(null);
  const [handledNonce, setHandledNonce] = useState(init.nonce);

  // Nouvelle demande de saut (paramètres de route) : appliquée pendant le rendu.
  if (jump && jump.nonce !== handledNonce) {
    setHandledNonce(jump.nonce);
    const ti = jump.topicId ? topicIndexOf(feed, jump.topicId) : Math.min(activeTopic, feed.length - 1);
    if (ti >= 0) {
      setActiveTopic(ti);
      const target = feed[ti];
      const si = slideIndexOf(target, jump.candidateId);
      if (target && si >= 0) setSlideMemory((m) => ({ ...m, [target.topic.id]: si }));
    }
  }

  const topicIndex = clampIndex(activeTopic, feed.length);
  const current = feed[topicIndex];
  const slideOf = (t: FeedTopic) => clampIndex(slideMemory[t.topic.id] ?? 0, t.slides.length);
  const currentSlide = current ? slideOf(current) : 0;
  const currentTopicId = current?.topic.id ?? '';
  const currentCandidateId = current?.slides[currentSlide]?.candidate.id ?? '';
  const activeKey = `${currentTopicId}|${currentSlide}`;

  // Pause choisie par l'utilisateur, propre au slide actif (remise à zéro à chaque slide).
  const userPaused = pauseState?.key === activeKey ? pauseState.paused : !autoplay;
  const paused = userPaused || vScrolling || hScrolling || !isFocused || !appActive || showOnboarding;
  const togglePause = () => setPauseState({ key: activeKey, paused: !userPaused });

  const goTopic = (index: number) => {
    if (index < 0 || index >= feed.length) return;
    setActiveTopic(index);
  };
  const goSlide = (topicId: string, index: number) => {
    const t = feed.find((f) => f.topic.id === topicId);
    if (!t || index < 0 || index >= t.slides.length) return;
    setSlideMemory((m) => (m[topicId] === index ? m : { ...m, [topicId]: index }));
  };
  const onSlideSettle = (topicId: string, index: number) =>
    setSlideMemory((m) => ((m[topicId] ?? 0) === index ? m : { ...m, [topicId]: index }));

  useEffect(() => {
    if (currentTopicId && currentCandidateId) onPositionChange?.(currentTopicId, currentCandidateId);
  }, [currentTopicId, currentCandidateId, onPositionChange]);

  // --- Pager vertical -----------------------------------------------------
  const listRef = useRef<FlatList<FeedTopic>>(null);
  const shownTopic = useRef(init.topicIndex);
  const shownHeight = useRef(0);
  const scrolling = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const height = size.height;

  useEffect(() => {
    const list = listRef.current;
    if (!list || height <= 0) return;
    if (shownTopic.current === topicIndex && shownHeight.current === height) return;
    const animated = shownHeight.current === height && Math.abs(shownTopic.current - topicIndex) <= 1;
    shownTopic.current = topicIndex;
    shownHeight.current = height;
    list.scrollToOffset({ offset: topicIndex * height, animated });
  }, [topicIndex, height]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  const settle = (y: number) => {
    if (settleTimer.current) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    if (height <= 0) return;
    const index = clampIndex(Math.round(y / height), feed.length);
    if (IS_WEB && Math.abs(y - index * height) > 2) {
      listRef.current?.scrollToOffset({ offset: index * height, animated: true });
      return;
    }
    shownTopic.current = index;
    scrolling.current = false;
    setVScrolling(false);
    setActiveTopic(index);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    if (!scrolling.current) {
      scrolling.current = true;
      setVScrolling(true);
    }
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => settle(y), SETTLE_MS);
  };

  // --- Clavier (web) --------------------------------------------------------
  useEffect(() => {
    if (!IS_WEB || !isFocused || showOnboarding || typeof document === 'undefined' || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      switch (e.key) {
        case 'ArrowDown':
        case 'PageDown':
          goTopic(topicIndex + 1);
          break;
        case 'ArrowUp':
        case 'PageUp':
          goTopic(topicIndex - 1);
          break;
        case 'ArrowRight':
          goSlide(current.topic.id, currentSlide + 1);
          break;
        case 'ArrowLeft':
          goSlide(current.topic.id, currentSlide - 1);
          break;
        case ' ':
          if (target?.getAttribute('role') === 'button') return;
          togglePause();
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // --- Rendu ----------------------------------------------------------------
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    const w = Math.round(width);
    const hh = Math.round(h);
    // Écran masqué (onglet inactif sur le web : taille nulle) : on garde la liste montée.
    if (w <= 0 || hh <= 0) return;
    if (w !== size.width || hh !== size.height) setSize({ width: w, height: hh });
  };

  const columnWidth = feedColumnWidth(size.width, size.height, IS_WEB);
  const wide = IS_WEB && columnWidth < size.width;

  const renderItem = ({ item, index }: ListRenderItemInfo<FeedTopic>) => (
    <TopicRow
      item={item}
      width={columnWidth}
      height={height}
      topInset={topInset}
      slideIndex={slideOf(item)}
      isActiveTopic={index === topicIndex}
      paused={paused}
      hasNextTopic={index < feed.length - 1}
      autoAdvance={autoAdvance}
      onTogglePause={togglePause}
      onSlideSettle={onSlideSettle}
      onScrollingChange={setHScrolling}
      onRequestSlide={goSlide}
      onNextTopic={() => goTopic(index + 1)}
    />
  );

  const ready = size.width > 0 && height > 0 && feed.length > 0;

  return (
    <View style={styles.root} onLayout={onLayout}>
      {ready ? (
        <View style={[styles.column, { width: columnWidth, height }]}>
          <FlatList
            ref={listRef}
            data={feed}
            keyExtractor={(t) => t.topic.id}
            renderItem={renderItem}
            extraData={{ topicIndex, slideMemory, paused, columnWidth, height, topInset, autoAdvance }}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
            initialScrollIndex={topicIndex > 0 ? topicIndex : undefined}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            windowSize={3}
            removeClippedSubviews={!IS_WEB}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
            decelerationRate="fast"
            disableIntervalMomentum
            bounces={false}
            overScrollMode="never"
            scrollsToTop={false}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustContentInsets={false}
            style={styles.list}
          />
          {showOnboarding ? <Onboarding onDone={onOnboardingDone} /> : null}
        </View>
      ) : null}

      {ready && wide && current ? (
        <>
          <View style={[styles.sideNav, { left: (size.width - columnWidth) / 2 - 64 }]}>
            <IconButton
              icon="chevron-back"
              variant="surface"
              accessibilityLabel="Candidat précédent"
              disabled={currentSlide <= 0}
              onPress={() => goSlide(current.topic.id, currentSlide - 1)}
            />
          </View>
          <View style={[styles.sideNav, { left: (size.width + columnWidth) / 2 + 16 }]}>
            <IconButton
              icon="chevron-forward"
              variant="surface"
              accessibilityLabel="Candidat suivant"
              disabled={currentSlide >= current.slides.length - 1}
              onPress={() => goSlide(current.topic.id, currentSlide + 1)}
            />
          </View>
          <View style={styles.vNav}>
            <IconButton
              icon="chevron-up"
              variant="surface"
              accessibilityLabel="Question précédente"
              disabled={topicIndex <= 0}
              onPress={() => goTopic(topicIndex - 1)}
            />
            <IconButton
              icon="chevron-down"
              variant="surface"
              accessibilityLabel="Question suivante"
              disabled={topicIndex >= feed.length - 1}
              onPress={() => goTopic(topicIndex + 1)}
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', overflow: 'hidden' },
  column: { overflow: 'hidden', backgroundColor: colors.bg },
  list: { flex: 1 },
  sideNav: { position: 'absolute', top: '50%', marginTop: -22 },
  vNav: { position: 'absolute', right: space.xl, top: '50%', marginTop: -50, gap: space.md },
});
