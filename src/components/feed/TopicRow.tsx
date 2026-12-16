import { useEffect, useRef } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import type { FeedSlide, FeedTopic } from '@/neutrality';
import { colors } from '@/theme/tokens';

import { ClipSlide } from './ClipSlide';
import { EmptyPositionSlide } from './EmptyPositionSlide';

/** Délai sans événement de défilement au-delà duquel le défilement est « au repos ». */
const SETTLE_MS = 140;

export interface TopicRowProps {
  item: FeedTopic;
  width: number;
  height: number;
  topInset: number;
  /** Index du slide horizontal affiché (mémorisé par le fil pour chaque question). */
  slideIndex: number;
  /** Question visible ET au repos verticalement. */
  isActiveTopic: boolean;
  paused: boolean;
  hasNextTopic: boolean;
  autoAdvance: boolean;
  onTogglePause(): void;
  /** Le défilement horizontal s'est arrêté sur `index`. */
  onSlideSettle(topicId: string, index: number): void;
  /** Début / fin d'un défilement horizontal. */
  onScrollingChange(scrolling: boolean): void;
  /** Demande d'affichage d'un slide (points, carte de fin, clavier). */
  onRequestSlide(topicId: string, index: number): void;
  onNextTopic(): void;
}

/**
 * Une question = une ligne du fil = pager horizontal (un slide par candidat).
 * L'index affiché est piloté par le parent (`slideIndex`) : un changement
 * externe fait défiler la liste ; un swipe de l'utilisateur remonte l'index
 * au parent via onSlideSettle.
 */
export function TopicRow({
  item,
  width,
  height,
  topInset,
  slideIndex,
  isActiveTopic,
  paused,
  hasNextTopic,
  autoAdvance,
  onTogglePause,
  onSlideSettle,
  onScrollingChange,
  onRequestSlide,
  onNextTopic,
}: TopicRowProps) {
  const listRef = useRef<FlatList<FeedSlide>>(null);
  const shownIndex = useRef(0);
  const shownWidth = useRef(0);
  const scrolling = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const topicId = item.topic.id;
  const count = item.slides.length;
  const names = item.slides.map((s) => s.candidate.name);
  const themeLabel = item.theme?.label ?? 'Sans thème';

  // Synchronise la position de la liste avec l'index demandé par le parent.
  useEffect(() => {
    const list = listRef.current;
    if (!list || width <= 0) return;
    if (shownIndex.current === slideIndex && shownWidth.current === width) return;
    const animated = shownWidth.current === width;
    shownIndex.current = slideIndex;
    shownWidth.current = width;
    list.scrollToOffset({ offset: slideIndex * width, animated });
  }, [slideIndex, width]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
      if (scrolling.current) onScrollingChange(false);
    },
    [],
  );

  const settle = (x: number) => {
    if (settleTimer.current) {
      clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
    const index = Math.max(0, Math.min(count - 1, Math.round(x / width)));
    // Web : si l'accrochage CSS n'a pas aligné la page, on l'aligne.
    if (Platform.OS === 'web' && Math.abs(x - index * width) > 2) {
      listRef.current?.scrollToOffset({ offset: index * width, animated: true });
      return;
    }
    shownIndex.current = index;
    if (scrolling.current) {
      scrolling.current = false;
      onScrollingChange(false);
    }
    onSlideSettle(topicId, index);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    if (!scrolling.current) {
      scrolling.current = true;
      onScrollingChange(true);
    }
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => settle(x), SETTLE_MS);
  };

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => settle(e.nativeEvent.contentOffset.x);

  const renderItem = ({ item: slide, index }: ListRenderItemInfo<FeedSlide>) => {
    const selectCandidate = (i: number) => onRequestSlide(topicId, i);
    const next = index + 1 < count ? item.slides[index + 1] : null;
    if (!slide.position || slide.position.clips.length === 0) {
      return (
        <EmptyPositionSlide
          candidate={slide.candidate}
          width={width}
          height={height}
          topInset={topInset}
          themeLabel={themeLabel}
          question={item.topic.question}
          names={names}
          slideIndex={index}
          onSelectCandidate={selectCandidate}
        />
      );
    }
    return (
      <ClipSlide
        topic={item.topic}
        themeLabel={themeLabel}
        candidate={slide.candidate}
        position={slide.position}
        width={width}
        height={height}
        topInset={topInset}
        names={names}
        slideIndex={index}
        active={isActiveTopic && index === slideIndex}
        paused={paused}
        onTogglePause={onTogglePause}
        onSelectCandidate={selectCandidate}
        onNextCandidate={() => (next ? onRequestSlide(topicId, index + 1) : onNextTopic())}
        onNextTopic={onNextTopic}
        nextCandidateName={next ? next.candidate.name : null}
        hasNextTopic={hasNextTopic}
        autoAdvance={autoAdvance}
      />
    );
  };

  return (
    <View style={[styles.root, { width, height }]}>
      <FlatList
        ref={listRef}
        data={item.slides}
        keyExtractor={(s) => s.candidate.id}
        renderItem={renderItem}
        extraData={{ isActiveTopic, slideIndex, paused, width, height, topInset, hasNextTopic, autoAdvance }}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        initialScrollIndex={slideIndex > 0 && slideIndex < count ? slideIndex : undefined}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews={Platform.OS !== 'web'}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumScrollEnd}
        decelerationRate="fast"
        disableIntervalMomentum
        directionalLockEnabled
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg },
});
