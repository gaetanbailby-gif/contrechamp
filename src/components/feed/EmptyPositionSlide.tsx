import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, Button } from '@/components/ui';
import { colors, space, type } from '@/theme/tokens';
import type { Candidate } from '@/types/content';

import { SlideOverlay } from './SlideOverlay';

export const EMPTY_POSITION_MESSAGE = 'Aucune intervention trouvée sur ce sujet dans les sources analysées à ce jour.';

export interface EmptyPositionSlideProps {
  candidate: Candidate;
  width: number;
  height: number;
  topInset: number;
  themeLabel: string;
  question: string;
  names: readonly string[];
  slideIndex: number;
  onSelectCandidate(index: number): void;
}

/**
 * Carte neutre d'un candidat sans extrait sur la question. La formulation ne
 * laisse pas entendre que le candidat se tait (ARCHITECTURE §1.1-4).
 */
export function EmptyPositionSlide({
  candidate,
  width,
  height,
  topInset,
  themeLabel,
  question,
  names,
  slideIndex,
  onSelectCandidate,
}: EmptyPositionSlideProps) {
  return (
    <View style={[styles.root, { width, height }]}>
      <View style={[styles.center, { paddingTop: topInset + 120 }]}>
        <Avatar name={candidate.name} size={76} />
        <Text style={styles.name}>{candidate.name}</Text>
        <Text style={styles.party}>{candidate.party}</Text>
        <View style={styles.rule} />
        <Text style={styles.message}>{EMPTY_POSITION_MESSAGE}</Text>
        <Button
          label="Comment les sources sont choisies"
          icon="information-circle-outline"
          variant="ghost"
          size="sm"
          onPress={() => router.navigate('/transparence')}
        />
      </View>
      <SlideOverlay
        topInset={topInset}
        themeLabel={themeLabel}
        question={question}
        names={names}
        slideIndex={slideIndex}
        onSelectCandidate={onSelectCandidate}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, overflow: 'hidden' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xxl,
    paddingBottom: 96,
    gap: space.xs,
  },
  name: { ...type.title, color: colors.text, marginTop: space.md, textAlign: 'center' },
  party: { ...type.callout, color: colors.textDim, textAlign: 'center' },
  rule: { width: 32, height: 2, backgroundColor: colors.border, marginVertical: space.lg },
  message: { ...type.body, color: colors.textDim, textAlign: 'center', maxWidth: 320, marginBottom: space.sm },
});
