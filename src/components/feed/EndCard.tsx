import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { colors, radius, space, type } from '@/theme/tokens';

import { AUTO_ADVANCE_MS } from './layout';

export interface EndCardProps {
  onReplay(): void;
  onNextCandidate(): void;
  onNextTopic(): void;
  /** Nom du candidat suivant (null = dernier candidat de la question). */
  nextCandidateName: string | null;
  /** La page suivante est la carte des candidats sans extrait (nextCandidateName est alors ignoré). */
  nextIsSummary?: boolean;
  hasNextTopic: boolean;
  /** Réglage « avance automatique ». */
  autoAdvance: boolean;
  /** Suspend le compte à rebours (écran masqué, défilement, feuille ouverte…). */
  hold: boolean;
}

/**
 * Carte de fin d'extrait : Revoir · Candidat suivant → · Question suivante ↓.
 * Avec l'avance automatique : passage au candidat suivant (ou à la question
 * suivante après le dernier) au bout de quelques secondes, annulable.
 */
export function EndCard({
  onReplay,
  onNextCandidate,
  onNextTopic,
  nextCandidateName: nextName,
  nextIsSummary = false,
  hasNextTopic,
  autoAdvance,
  hold,
}: EndCardProps) {
  const [cancelled, setCancelled] = useState(false);
  const hasNext = nextIsSummary || nextName !== null;
  const nextCandidateName = hasNext ? (nextIsSummary ? 'candidats sans extrait' : nextName) : null;
  const nextButton = nextIsSummary ? 'Candidats sans extrait' : 'Candidat suivant';
  const canAdvance = nextCandidateName !== null || hasNextTopic;
  const counting = autoAdvance && !cancelled && canAdvance;

  useEffect(() => {
    if (!counting || hold) return;
    const t = setTimeout(() => {
      if (nextCandidateName !== null) onNextCandidate();
      else onNextTopic();
    }, AUTO_ADVANCE_MS);
    return () => clearTimeout(t);
  }, [counting, hold, nextCandidateName, onNextCandidate, onNextTopic]);

  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">
          Extrait terminé
        </Text>
        {counting ? (
          <Text style={styles.subtitle} accessibilityLiveRegion="polite">
            {nextCandidateName !== null ? `Suite : ${nextCandidateName}` : 'Suite : question suivante'}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {nextCandidateName !== null ? (
            <Button
              label={nextButton}
              icon="arrow-forward"
              iconPosition="right"
              onPress={onNextCandidate}
              fullWidth
              accessibilityLabel={nextIsSummary ? nextButton : `Candidat suivant : ${nextCandidateName}`}
            />
          ) : null}
          {hasNextTopic ? (
            <Button
              label="Question suivante"
              icon="arrow-down"
              iconPosition="right"
              variant={nextCandidateName !== null ? 'secondary' : 'primary'}
              onPress={onNextTopic}
              fullWidth
            />
          ) : null}
          <Button label="Revoir" icon="refresh" variant="ghost" onPress={onReplay} fullWidth />
          {counting ? (
            <Button
              label="Annuler l’avance automatique"
              variant="ghost"
              size="sm"
              onPress={() => setCancelled(true)}
              fullWidth
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    padding: space.xl,
    gap: space.xs,
  },
  title: { ...type.headline, color: colors.text, textAlign: 'center' },
  subtitle: { ...type.caption, color: colors.textDim, textAlign: 'center' },
  actions: { gap: space.sm, marginTop: space.lg },
});
