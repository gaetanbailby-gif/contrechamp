import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { Button } from '@/components/ui';
import { colors, HIT, radius, space, type } from '@/theme/tokens';
import type { Candidate } from '@/types/content';

import { AUTO_ADVANCE_MS, OVERLAY_PAD } from './layout';
import { SlideOverlay } from './SlideOverlay';

export const EMPTY_POSITION_MESSAGE = 'Aucune intervention trouvée sur ce sujet dans les sources analysées à ce jour.';
export const ABSENT_SUMMARY_TITLE = 'Sans intervention trouvée sur cette question';
/** Libellé de la carte dans l'indicateur et la liste des candidats. */
export const ABSENT_SUMMARY_LABEL = 'Sans intervention trouvée';
/** La carte se lit (liste de noms) : délai d'avance automatique plus long que pour un extrait. */
const SUMMARY_ADVANCE_MS = AUTO_ADVANCE_MS * 2;

export interface AbsentSummarySlideProps {
  /** Candidats non retirés sans extrait, déjà triés par ordre alphabétique (buildFeed). */
  candidates: readonly Candidate[];
  width: number;
  height: number;
  topInset: number;
  themeLabel: string;
  question: string;
  /** Libellés des pages de la question (indicateur). */
  names: readonly string[];
  slideIndex: number;
  onSelectCandidate(index: number): void;
  /** Candidat visé par un lien direct (?candidate=) : mis en évidence dans la liste. */
  highlightCandidateId?: string;
  /** Carte visible et au repos. */
  active: boolean;
  paused: boolean;
  autoAdvance: boolean;
  hasNextTopic: boolean;
  onNextTopic(): void;
}

/**
 * Carte unique, en fin de question, nommant ensemble les candidats sans
 * extrait (ARCHITECTURE §1.1-4) : même traitement pour tous (pastilles
 * identiques, ordre alphabétique, aucun décompte), formulation qui ne laisse
 * pas entendre que le candidat se tait, lien vers la méthodologie.
 */
export function AbsentSummarySlide({
  candidates,
  width,
  height,
  topInset,
  themeLabel,
  question,
  names,
  slideIndex,
  onSelectCandidate,
  highlightCandidateId,
  active,
  paused,
  autoAdvance,
  hasNextTopic,
  onNextTopic,
}: AbsentSummarySlideProps) {
  const [overlayTop, setOverlayTop] = useState<number | null>(null);
  const [listBox, setListBox] = useState(0);
  const [listContent, setListContent] = useState(0);
  const [cancelled, setCancelled] = useState(false);

  // Avance automatique vers la question suivante (annulable, suspendue en pause).
  const counting = active && autoAdvance && hasNextTopic && !cancelled;
  useEffect(() => {
    if (!counting || paused) return;
    const t = setTimeout(onNextTopic, SUMMARY_ADVANCE_MS);
    return () => clearTimeout(t);
  }, [counting, paused, onNextTopic]);

  // Carte quittée : l'annulation ne vaut que pour ce passage.
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    if (!active) setCancelled(false);
  }

  const top = overlayTop ?? topInset + 140;
  // Pastilles plus petites si la liste complète ne tient pas (puis défilement en dernier recours).
  const [small, setSmall] = useState(false);
  if (!small && listContent > 0 && listBox > 0 && listContent > listBox + 1) setSmall(true);

  return (
    <View style={[styles.root, { width, height }]}>
      <View style={[styles.body, { top }]}>
        <Text style={styles.title} accessibilityRole="header">
          {ABSENT_SUMMARY_TITLE}
        </Text>
        <Text style={styles.message}>{EMPTY_POSITION_MESSAGE}</Text>
        <Text style={styles.order}>Par ordre alphabétique</Text>

        <View style={styles.listBox} onLayout={(e: LayoutChangeEvent) => setListBox(e.nativeEvent.layout.height)}>
          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={listContent > listBox}
            scrollEnabled={listContent > listBox + 1}
            onContentSizeChange={(_, h) => setListContent(h)}
            contentContainerStyle={styles.chips}
          >
            {candidates.map((c) => {
              const highlighted = c.id === highlightCandidateId;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => router.push({ pathname: '/candidat/[id]', params: { id: c.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.name}, ${c.party}`}
                  accessibilityHint="Ouvre la fiche du candidat"
                  hitSlop={small ? 4 : 2}
                  style={({ pressed }) => [
                    styles.chip,
                    small && styles.chipSmall,
                    highlighted && styles.chipHighlighted,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.chipText, small && styles.chipTextSmall]} numberOfLines={1}>
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.footer}>
          {counting && !paused ? (
            <View style={styles.countRow}>
              <Text style={styles.countText} accessibilityLiveRegion="polite">
                Question suivante dans quelques secondes
              </Text>
              <Pressable
                onPress={() => setCancelled(true)}
                accessibilityRole="button"
                accessibilityLabel="Annuler l’avance automatique"
                hitSlop={12}
              >
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Comment les sources sont choisies"
              icon="information-circle-outline"
              variant="ghost"
              size="sm"
              onPress={() => router.navigate('/transparence')}
            />
            {hasNextTopic ? (
              <Button
                label="Question suivante"
                icon="arrow-down"
                iconPosition="right"
                variant="secondary"
                size="sm"
                onPress={onNextTopic}
              />
            ) : null}
          </View>
        </View>
      </View>

      <SlideOverlay
        topInset={topInset}
        themeLabel={themeLabel}
        question={question}
        names={names}
        slideIndex={slideIndex}
        onSelectCandidate={onSelectCandidate}
        lastIsSummary
        showBottom={false}
        onTopLayout={setOverlayTop}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, overflow: 'hidden' },
  body: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: OVERLAY_PAD,
    paddingTop: space.md,
    paddingBottom: space.lg,
    gap: space.xs,
  },
  title: { ...type.headline, color: colors.text },
  message: { ...type.callout, color: colors.textDim },
  order: { ...type.caption, color: colors.textFaint, marginTop: space.xs },
  listBox: { flex: 1, minHeight: HIT, marginTop: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingVertical: space.xxs },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSmall: { minHeight: 30, paddingHorizontal: space.sm + 2 },
  chipHighlighted: { borderColor: colors.text },
  chipText: { ...type.callout, color: colors.text },
  chipTextSmall: { ...type.caption, color: colors.text },
  pressed: { opacity: 0.6 },
  footer: { gap: space.sm, marginTop: space.sm },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  countText: { ...type.caption, color: colors.textDim, flexShrink: 1 },
  cancel: { ...type.caption, color: colors.text, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
