import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ClipPlayer, openInBrowser } from '@/components/player';
import { isUserClip } from '@/data/merge';
import { useRatings } from '@/state/RatingsProvider';
import { useSessionMuted } from '@/state/session';
import { colors, space } from '@/theme/tokens';
import type { Candidate, Position, RatingValue, Topic } from '@/types/content';

import { ActionRail } from './ActionRail';
import { ClipDetailsSheet } from './ClipDetailsSheet';
import { EndCard } from './EndCard';
import { hapticImpact } from './haptics';
import { OVERLAY_PAD, RAIL_WIDTH } from './layout';
import { ClipInfo, SlideOverlay } from './SlideOverlay';

export interface ClipSlideProps {
  topic: Topic;
  themeLabel: string;
  candidate: Candidate;
  position: Position;
  width: number;
  height: number;
  topInset: number;
  /** Noms des candidats de la question (indicateur). */
  names: readonly string[];
  slideIndex: number;
  /** Seul le slide visible est actif (un seul lecteur monté à la fois). */
  active: boolean;
  /** Pause demandée par le fil (pause utilisateur, défilement, écran masqué…). */
  paused: boolean;
  onTogglePause(): void;
  onSelectCandidate(index: number): void;
  onNextCandidate(): void;
  onNextTopic(): void;
  nextCandidateName: string | null;
  hasNextTopic: boolean;
  autoAdvance: boolean;
}

/** Plateformes dont le lecteur contrôle le son (bouton « Son » utile). */
const AUDIO_PLATFORMS = new Set(['youtube', 'tiktok', 'video']);

/**
 * Un slide = l'extrait d'un candidat sur une question : lecteur plein cadre +
 * overlay (question, candidat, résumé, source, actions) + carte de fin.
 */
export function ClipSlide({
  topic,
  themeLabel,
  candidate,
  position,
  width,
  height,
  topInset,
  names,
  slideIndex,
  active,
  paused,
  onTogglePause,
  onSelectCandidate,
  onNextCandidate,
  onNextTopic,
  nextCandidateName,
  hasNextTopic,
  autoAdvance,
}: ClipSlideProps) {
  const { getRating, rate } = useRatings();
  const [muted, setMuted] = useSessionMuted();
  const [clipIndex, setClipIndex] = useState(0);
  const [ended, setEnded] = useState(false);
  const [replay, setReplay] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [interactive, setInteractive] = useState(false);

  // Slide désactivé (on a swipé ailleurs) : la carte de fin disparaît.
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    if (!active) setEnded(false);
  }

  const clips = position.clips;
  const index = Math.min(clipIndex, clips.length - 1);
  const clip = clips[index];
  const rating = getRating(topic.id, candidate.id)?.value;
  const playerHeight = Math.max(0, height - topInset);

  const handleRate = (value: RatingValue) => {
    hapticImpact();
    rate(topic.id, candidate.id, rating === value ? null : value);
  };

  const selectClip = (i: number) => {
    setClipIndex(i);
    setEnded(false);
  };

  const replayClip = () => {
    setEnded(false);
    setReplay((n) => n + 1);
  };

  const toggleMute = () => setMuted(!muted);
  const openOriginal = (url: string) => void openInBrowser(url);

  return (
    <View style={[styles.root, { width, height }]}>
      <View style={[styles.player, { top: topInset, width, height: playerHeight }]}>
        <Fragment key={`${clip.id}:${replay}`}>
          <ClipPlayer
            clip={clip}
            active={active}
            paused={paused || detailsOpen || ended}
            muted={muted}
            width={width}
            height={playerHeight}
            onTogglePause={onTogglePause}
            onToggleMute={toggleMute}
            onEnded={() => {
              if (active) setEnded(true);
            }}
            onInteractiveChange={setInteractive}
          />
        </Fragment>
      </View>

      {interactive ? null : (
        <SlideOverlay
          topInset={topInset}
          themeLabel={themeLabel}
          question={topic.question}
          names={names}
          slideIndex={slideIndex}
          onSelectCandidate={onSelectCandidate}
          info={
            <ClipInfo
              candidate={candidate}
              clip={clip}
              isUserClip={isUserClip(clip)}
              clipIndex={index}
              clipCount={clips.length}
              onNextClip={() => selectClip((index + 1) % clips.length)}
              onOpenCandidate={() => router.push({ pathname: '/candidat/[id]', params: { id: candidate.id } })}
              textWidth={width - OVERLAY_PAD - RAIL_WIDTH - space.md}
            />
          }
          rail={
            <ActionRail
              rating={rating}
              onRate={handleRate}
              onDetails={() => setDetailsOpen(true)}
              onOpen={() => openOriginal(clip.url)}
              onToggleMute={AUDIO_PLATFORMS.has(clip.platform) ? toggleMute : undefined}
              muted={muted}
            />
          }
        />
      )}

      {ended && active ? (
        <EndCard
          onReplay={replayClip}
          onNextCandidate={onNextCandidate}
          onNextTopic={onNextTopic}
          nextCandidateName={nextCandidateName}
          hasNextTopic={hasNextTopic}
          autoAdvance={autoAdvance}
          hold={paused || detailsOpen}
        />
      ) : null}

      {detailsOpen ? (
        <ClipDetailsSheet
          visible={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          topic={topic}
          themeLabel={themeLabel}
          candidate={candidate}
          position={position}
          clipIndex={index}
          onSelectClip={(i) => {
            selectClip(i);
            setDetailsOpen(false);
          }}
          onOpenOriginal={openOriginal}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, overflow: 'hidden' },
  player: { position: 'absolute', left: 0 },
});
