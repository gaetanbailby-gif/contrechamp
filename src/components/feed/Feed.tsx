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
import { pageCount, pageIndexOf, pageKeyAt, SUMMARY_KEY } from './pages';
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
  /**
   * Appelé quand la question / la page affichées changent. `candidateId` est
   * l'id du candidat du slide, ou, sur la carte récapitulative, l'id du
   * candidat sans extrait visé par un lien direct, sinon SUMMARY_KEY. Ces
   * valeurs sont acceptées en retour par initialCandidateId.
   */
  onPositionChange?(topicId: string, candidateId: string): void;
}

function topicIndexOf(feed: FeedTopic[], topicId: string | undefined): number {
  if (!topicId) return -1;
  return feed.findIndex((t) => t.topic.id === topicId);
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
    // Position horizontale mémorisée par CLÉ (id du candidat / SUMMARY_KEY), pas
    // par index : si le fil est reconstruit et l'ordre des candidats change, on
    // reste sur le même candidat.
    const slides: Record<string, string> = {};
    const target = feed[topicIndex];
    if (target && candidateId && pageIndexOf(target, candidateId) >= 0) slides[target.topic.id] = candidateId;
    return { topicIndex, slides, nonce: jump?.nonce ?? 0 };
  });

  const [activeTopic, setActiveTopic] = useState(init.topicIndex);
  const [slideMemory, setSlideMemory] = useState<Record<string, string>>(init.slides);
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
      const key = jump.candidateId;
      if (target && key && pageIndexOf(target, key) >= 0) setSlideMemory((m) => ({ ...m, [target.topic.id]: key }));
    }
  }

  const topicIndex = clampIndex(activeTopic, feed.length);
  const current = feed[topicIndex];
  const slideOf = (t: FeedTopic) => Math.max(0, pageIndexOf(t, slideMemory[t.topic.id]));
  /** Candidat sans extrait visé par un lien direct (mis en évidence sur la carte récapitulative). */
  const highlightOf = (t: FeedTopic) => {
    const key = slideMemory[t.topic.id];
    return key && t.missing.some((c) => c.id === key) ? key : undefined;
  };
  const currentSlide = current ? slideOf(current) : 0;
  const currentPages = current ? pageCount(current) : 0;
  const currentTopicId = current?.topic.id ?? '';
  const currentCandidateId = current
    ? currentSlide < current.slides.length
      ? current.slides[currentSlide].candidate.id
      : (highlightOf(current) ?? SUMMARY_KEY)
    : '';
  const activeKey = `${currentTopicId}|${currentSlide}`;

  // Pause choisie par l'utilisateur, propre au slide actif (remise à zéro à chaque slide).
  const userPaused = pauseState?.key === activeKey ? pauseState.paused : !autoplay;
  const suspended = !isFocused || !appActive;
  const paused = userPaused || vScrolling || hScrolling || suspended || showOnboarding;
  const togglePause = () => setPauseState({ key: activeKey, paused: !userPaused });

  const goTopic = (index: number) => {
    if (index < 0 || index >= feed.length) return;
    setActiveTopic(index);
  };
  const goSlide = (topicId: string, index: number) => {
    const t = feed.find((f) => f.topic.id === topicId);
    const key = t ? pageKeyAt(t, index) : undefined;
    if (!t || !key) return;
    // Déjà sur cette page (ex. carte récapitulative avec un candidat mis en évidence) : inchangé.
    setSlideMemory((m) => (pageIndexOf(t, m[topicId]) === index ? m : { ...m, [topicId]: key }));
  };
  const onSlideSettle = (topicId: string, index: number) => {
    const t = feed.find((f) => f.topic.id === topicId);
    const key = t ? pageKeyAt(t, index) : undefined;
    if (!t || !key) return;
    setSlideMemory((m) => (Math.max(0, pageIndexOf(t, m[topicId])) === index ? m : { ...m, [topicId]: key }));
  };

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
      highlightCandidateId={highlightOf(item)}
      isActiveTopic={index === topicIndex}
      paused={paused}
      suspended={suspended}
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

  // --- Molette / pavé tactile (web) ----------------------------------------
  // L'accrochage CSS seul ramène un cran de molette (≈ 120 px) à la même page :
  // un geste de molette vertical = une question, sans compter l'inertie.
  const goTopicRef = useRef((_delta: number) => {});
  useEffect(() => {
    goTopicRef.current = (delta: number) => goTopic(topicIndex + delta);
  });
  const wheel = useRef({ lastEvent: 0, lastMove: 0 });
  useEffect(() => {
    if (!IS_WEB || !ready || !isFocused || showOnboarding) return;
    const list = listRef.current as unknown as { getScrollableNode?(): unknown } | null;
    const node = list?.getScrollableNode?.() as HTMLElement | undefined;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || e.ctrlKey) return;
      // Zone défilante imbriquée (liste de la carte récapitulative…) : on la laisse défiler.
      for (let el = e.target as HTMLElement | null; el && el !== node; el = el.parentElement) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          const canScroll = e.deltaY > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
          if (canScroll) return;
        }
      }
      e.preventDefault();
      const now = Date.now();
      const st = wheel.current;
      const gap = now - st.lastEvent;
      st.lastEvent = now;
      // Même geste (événements rapprochés, inertie) : une seule question par geste.
      if (gap < 250 && now - st.lastMove < 1200) return;
      if (now - st.lastMove < 350) return;
      st.lastMove = now;
      goTopicRef.current(e.deltaY > 0 ? 1 : -1);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [ready, isFocused, showOnboarding]);

  return (
    <View style={styles.root} onLayout={onLayout}>
      {ready ? (
        <View style={[styles.column, { width: columnWidth, height }]}>
          <FlatList
            ref={listRef}
            data={feed}
            keyExtractor={(t) => t.topic.id}
            renderItem={renderItem}
            extraData={{ topicIndex, slideMemory, paused, suspended, columnWidth, height, topInset, autoAdvance }}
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
              disabled={currentSlide >= currentPages - 1}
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
