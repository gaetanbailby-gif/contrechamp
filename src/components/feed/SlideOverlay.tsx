import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { statusLabel } from '@/components/screens/helpers';
import { Avatar, Badge, Chip } from '@/components/ui';
import { formatDateFr, formatDuration } from '@/lib/format';
import { clipDuration, platformLabel } from '@/lib/platforms';
import { colors, HIT, space, type } from '@/theme/tokens';
import type { Candidate, Clip } from '@/types/content';

import { CandidateDots } from './CandidateDots';
import { OVERLAY_PAD } from './layout';

/** Typographie française : espace insécable avant ? ! : ; » (évite un « ? » seul en fin de ligne). */
export function frenchSpacing(text: string): string {
  return text.replace(/ ([?!:;»])/g, '\u00A0$1').replace(/« /g, '«\u00A0');
}

const BOTTOM_PAD = space.lg;

const SHADOW = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };

export interface SlideOverlayProps {
  /** Marge haute (zone sûre) au-dessus de la question. */
  topInset: number;
  themeLabel: string;
  question: string;
  /** Noms des candidats de la question, dans l'ordre des slides. */
  names: readonly string[];
  slideIndex: number;
  onSelectCandidate(index: number): void;
  /** Bloc d'informations en bas à gauche (candidat, résumé, source). */
  info?: ReactNode;
  /** Colonne d'actions en bas à droite. */
  rail?: ReactNode;
  /** La dernière page de la question est la carte récapitulative (indicateur). */
  lastIsSummary?: boolean;
  /** Bloc du bas (dégradé + infos) ; false pour la carte récapitulative. Défaut true. */
  showBottom?: boolean;
  /** Bas du bloc question, mesuré depuis le haut du slide. */
  onTopLayout?(bottom: number): void;
  /** Hauteur du bloc du bas (candidat, résumé, actions), mesurée. */
  onBottomLayout?(height: number): void;
  /** Hauteur occupée par la seule colonne d'infos (gauche) depuis le bas du slide, mesurée. */
  onInfoLayout?(height: number): void;
}

/**
 * Calque d'informations posé sur le lecteur : en haut, thème + question ; en
 * bas, informations du candidat, actions et indicateur des candidats. Les
 * zones non interactives laissent passer les touches (tap = pause, swipes).
 */
export function SlideOverlay({
  topInset,
  themeLabel,
  question,
  names,
  slideIndex,
  onSelectCandidate,
  info,
  rail,
  lastIsSummary = false,
  showBottom = true,
  onTopLayout,
  onBottomLayout,
  onInfoLayout,
}: SlideOverlayProps) {
  const [rowWidth, setRowWidth] = useState<number | undefined>(undefined);
  const onRowLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== rowWidth) setRowWidth(w);
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.boxNone]}>
      <View style={[styles.top, styles.boxNone]}>
        <LinearGradient colors={colors.scrimTop} style={[StyleSheet.absoluteFill, styles.none]} />
        <View
          style={[{ paddingTop: topInset + space.md, paddingHorizontal: OVERLAY_PAD }, styles.boxNone]}
          onLayout={
            onTopLayout
              ? (e) => onTopLayout(Math.ceil(e.nativeEvent.layout.y + e.nativeEvent.layout.height))
              : undefined
          }
        >
          <View style={[styles.topRow, styles.boxNone]} onLayout={onRowLayout}>
            <View style={[styles.themeWrap, styles.none]}>
              <Chip label={themeLabel} variant="overlay" size="sm" />
            </View>
            <CandidateDots
              names={names}
              index={slideIndex}
              onSelect={onSelectCandidate}
              lastIsSummary={lastIsSummary}
              availableWidth={rowWidth}
            />
          </View>
          <Text style={[styles.question, styles.none]} numberOfLines={3} accessibilityRole="header">
            {frenchSpacing(question)}
          </Text>
        </View>
      </View>

      {showBottom ? (
        <View
          style={[styles.bottom, styles.boxNone]}
          onLayout={onBottomLayout ? (e) => onBottomLayout(Math.ceil(e.nativeEvent.layout.height)) : undefined}
        >
          <LinearGradient colors={colors.scrimBottom} style={[styles.bottomScrim, styles.none]} />
          <View style={[styles.bottomRow, styles.boxNone]}>
            <View
              style={[styles.info, styles.boxNone]}
              onLayout={
                onInfoLayout ? (e) => onInfoLayout(Math.ceil(e.nativeEvent.layout.height) + BOTTOM_PAD) : undefined
              }
            >
              {info}
            </View>
            {rail}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export interface CandidateLineProps {
  candidate: Candidate;
  onPress?(): void;
  size?: number;
}

/** Avatar neutre + nom + parti (identique pour tous les candidats ; « Retiré(e) » si retrait). */
export function CandidateLine({ candidate, onPress, size = 40 }: CandidateLineProps) {
  const withdrawn = candidate.status === 'withdrawn';
  const body = (
    <>
      <Avatar name={candidate.name} size={size} />
      <View style={styles.candidateTexts}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, styles.nameText]} numberOfLines={1}>
            {candidate.name}
          </Text>
          {withdrawn ? <Badge label={statusLabel(candidate.status)} /> : null}
        </View>
        <Text style={styles.party} numberOfLines={1}>
          {candidate.party}
        </Text>
      </View>
    </>
  );
  if (!onPress) return <View style={styles.candidate}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${candidate.name}, ${candidate.party}${withdrawn ? `, ${statusLabel(candidate.status)}` : ''}`}
      accessibilityHint="Ouvre la fiche du candidat"
      style={({ pressed }) => [styles.candidate, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

/** « France Inter · 12 déc. 2026 · 1:24 · YouTube » */
export function sourceLine(clip: Clip): string {
  const parts = [clip.sourceName, formatDateFr(clip.publishedAt)];
  const d = clipDuration(clip);
  if (d != null && d > 0) parts.push(formatDuration(d));
  parts.push(platformLabel(clip.platform));
  return parts.filter((p) => p && p.trim() !== '').join(' · ');
}

export interface ClipInfoProps {
  candidate: Candidate;
  clip: Clip;
  isUserClip: boolean;
  clipIndex: number;
  clipCount: number;
  onNextClip(): void;
  onOpenCandidate?(): void;
  /** Largeur du bloc de texte (pour savoir si le résumé dépasse 2 lignes). */
  textWidth: number;
}

/** Bloc bas-gauche d'un extrait : candidat, résumé dépliable, source, badges. */
export function ClipInfo({
  candidate,
  clip,
  isUserClip,
  clipIndex,
  clipCount,
  onNextClip,
  onOpenCandidate,
  textWidth,
}: ClipInfoProps) {
  const [expanded, setExpanded] = useState(false);
  const unverified = clip.verified === false;
  // Estimation (≈ 6,6 pt par caractère en 14 pt) : « plus » seulement si le résumé dépasse 2 lignes.
  const overflows = clip.summary.length > Math.floor(Math.max(120, textWidth - 36) / 6.6) * 2 - 4;

  return (
    <View style={[styles.infoInner, styles.boxNone]}>
      <CandidateLine candidate={candidate} onPress={onOpenCandidate} />
      {overflows ? (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={clip.summary}
          accessibilityHint={expanded ? 'Réduire le résumé' : 'Afficher tout le résumé'}
          accessibilityState={{ expanded }}
          style={styles.summaryRow}
        >
          <Text style={[styles.summary, styles.flex]} numberOfLines={expanded ? 10 : 2}>
            {clip.summary}
          </Text>
          <Text style={styles.more}>{expanded ? 'moins' : 'plus'}</Text>
        </Pressable>
      ) : (
        <Text style={[styles.summary, styles.none]}>{clip.summary}</Text>
      )}
      <Text style={[styles.source, styles.none]} numberOfLines={1}>
        {sourceLine(clip)}
      </Text>
      {unverified || isUserClip || clipCount > 1 ? (
        <View style={[styles.badges, styles.boxNone]}>
          {unverified ? <Badge label="Non vérifié" variant="signal" icon="alert-circle" /> : null}
          {isUserClip ? <Badge label="Ajout personnel" icon="person-outline" /> : null}
          {clipCount > 1 ? (
            <Chip
              label={`Autre extrait (${clipIndex + 1}/${clipCount})`}
              icon="albums-outline"
              variant="overlay"
              size="sm"
              onPress={onNextClip}
              accessibilityLabel={`Autre extrait, ${clipIndex + 1} sur ${clipCount}`}
              accessibilityHint="Affiche l’extrait suivant de ce candidat sur cette question"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  boxNone: { pointerEvents: 'box-none' },
  none: { pointerEvents: 'none' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingBottom: space.xxl },
  topRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  themeWrap: { flexShrink: 1 },
  question: {
    ...type.title,
    color: colors.text,
    marginTop: space.sm,
    paddingRight: space.xl,
    ...SHADOW,
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bottomScrim: { position: 'absolute', left: 0, right: 0, bottom: 0, top: -96 },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingLeft: OVERLAY_PAD,
    paddingRight: space.xs,
    paddingBottom: BOTTOM_PAD,
    gap: space.sm,
  },
  info: { flex: 1, minWidth: 0 },
  infoInner: { gap: space.sm },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: HIT, alignSelf: 'flex-start', maxWidth: '100%' },
  candidateTexts: { flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  nameText: { flexShrink: 1 },
  name: { ...type.headline, color: colors.text, ...SHADOW },
  party: { ...type.caption, color: colors.textDim, ...SHADOW },
  pressed: { opacity: 0.7 },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  flex: { flex: 1 },
  summary: { ...type.callout, color: colors.text, ...SHADOW },
  more: { ...type.caption, color: colors.text, fontWeight: '700', ...SHADOW },
  source: { ...type.caption, color: colors.textFaint, fontWeight: '500' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
});

