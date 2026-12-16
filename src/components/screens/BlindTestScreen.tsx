import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Caption, Card, Chip, EmptyState, IconButton, Screen } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { useRatings } from '@/state/RatingsProvider';
import { refreshSessionSeed } from '@/state/session';
import { colors, HIT, radius, space, type } from '@/theme/tokens';
import type { RatingValue } from '@/types/content';

import { buildBlindItems, propositionLetter } from './logic';

const RATING_OPTIONS: readonly { value: RatingValue; label: string }[] = [
  { value: 'agree', label: 'D’accord' },
  { value: 'neutral', label: 'Mitigé' },
  { value: 'disagree', label: 'Pas d’accord' },
];

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/boussole');
}

/**
 * Test à l'aveugle : propositions anonymisées, avis enregistrés avec blind = true
 * (séparément des avis donnés dans le fil). Une fois les auteurs révélés, les
 * avis de la question sont figés : un avis donné en connaissant le nom ne doit
 * pas être compté comme « à l'aveugle ».
 */
export function BlindTestScreen() {
  const { content, status } = useContent();
  const { getRating, rate } = useRatings();
  // Graine du jour partagée, lue une fois à l'ouverture : l'ordre ne change pas pendant le test.
  const [seed] = useState(() => refreshSessionSeed());
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [ratedCount, setRatedCount] = useState(0);

  const items = useMemo(() => {
    const labels = new Map(content.themes.map((t) => [t.id, t.label]));
    return buildBlindItems(content.topics, content.candidates, labels, seed);
  }, [content, seed]);
  const candidateById = useMemo(() => new Map(content.candidates.map((c) => [c.id, c])), [content.candidates]);

  const header = <Stack.Screen options={{ headerRight: () => <IconButton icon="close" accessibilityLabel="Fermer le test" onPress={close} /> }} />;

  if (status === 'loading' && content.topics.length === 0) {
    return (
      <Screen scroll={false} edges={['bottom']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  if (items.length === 0) {
    return (
      <Screen scroll={false} edges={['bottom']}>
        {header}
        <EmptyState
          style={styles.center}
          icon="eye-off-outline"
          title="Pas encore de question comparable"
          message="Le test à l’aveugle nécessite des questions sur lesquelles au moins deux candidats se sont exprimés."
          actionLabel="Fermer"
          onAction={close}
        />
      </Screen>
    );
  }

  if (index >= items.length) {
    return (
      <Screen scroll={false} edges={['bottom']}>
        {header}
        <EmptyState
          style={styles.center}
          icon="checkmark-circle-outline"
          title="Test terminé"
          message={`Vous avez répondu aux ${items.length} questions du jour. Vos avis à l’aveugle sont visibles dans la Boussole, avec le filtre « À l’aveugle uniquement ».`}
          actionLabel="Voir ma boussole"
          onAction={() => router.navigate({ pathname: '/boussole', params: { filtre: 'aveugle' } })}
          secondaryActionLabel="Recommencer"
          onSecondaryAction={() => {
            setIndex(0);
            setRevealed(false);
          }}
        />
      </Screen>
    );
  }

  const item = items[index];
  const isLast = index === items.length - 1;

  const goNext = () => {
    setRevealed(false);
    setIndex((i) => i + 1);
  };

  return (
    <Screen key={item.topic.id} edges={['bottom']}>
      {header}
      <View style={styles.progressRow}>
        <Text style={styles.progress} accessibilityLabel={`Question ${index + 1} sur ${items.length}`}>
          {index + 1} / {items.length}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((index + 1) / items.length) * 100}%` }]} />
        </View>
      </View>

      {item.themeLabel ? <Chip label={item.themeLabel} size="sm" /> : null}
      <Text style={styles.question} accessibilityRole="header">
        {item.topic.question}
      </Text>
      <Caption style={styles.instructions}>
        Les auteurs sont masqués et l’ordre est tiré au sort. Donnez votre avis sur chaque proposition, puis révélez les auteurs si vous le souhaitez.
      </Caption>

      <View style={styles.list}>
        {item.propositions.map((p, i) => {
          const letter = propositionLetter(i);
          // Seul l'avis à l'aveugle est montré : l'avis donné dans le fil (nom visible)
          // n'est jamais pré-sélectionné, il trahirait l'auteur de la proposition.
          const selectedValue = getRating(item.topic.id, p.candidateId, true)?.value;
          const candidate = candidateById.get(p.candidateId);
          return (
            <Card key={p.candidateId} style={styles.card}>
              <Text style={styles.propTitle}>Proposition {letter}</Text>
              <Text style={styles.stance}>{p.stance}</Text>
              <View style={styles.ratingRow} accessibilityRole="radiogroup" accessibilityLabel={`Votre avis sur la proposition ${letter}`}>
                {RATING_OPTIONS.map((opt) => {
                  const selected = selectedValue === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      disabled={revealed}
                      onPress={() => {
                        if (revealed) return;
                        if (selected) {
                          rate(item.topic.id, p.candidateId, null, true);
                          setRatedCount((n) => Math.max(0, n - 1));
                        } else {
                          if (!selectedValue) setRatedCount((n) => n + 1);
                          rate(item.topic.id, p.candidateId, opt.value, true);
                        }
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected, checked: selected, disabled: revealed }}
                      accessibilityLabel={`${opt.label}, proposition ${letter}`}
                      style={({ pressed }) => [
                        styles.ratingBtn,
                        selected && styles.ratingBtnSelected,
                        revealed && !selected && styles.ratingBtnFrozen,
                        pressed && !revealed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.ratingLabel, selected && styles.ratingLabelSelected]} numberOfLines={1}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {revealed && candidate ? (
                <View style={styles.reveal} accessibilityLiveRegion="polite">
                  <Text style={styles.revealName}>{candidate.name}</Text>
                  <Text style={styles.revealParty}>{candidate.party}</Text>
                </View>
              ) : null}
            </Card>
          );
        })}
      </View>

      {revealed ? (
        <Caption style={styles.frozen} accessibilityLiveRegion="polite">
          Avis figés après la révélation : seuls les avis donnés sans connaître les auteurs comptent comme « à l’aveugle ».
        </Caption>
      ) : null}

      <View style={styles.actions}>
        {!revealed ? (
          <Button label="Révéler les auteurs" icon="eye-outline" variant="secondary" fullWidth onPress={() => setRevealed(true)} />
        ) : null}
        <Button
          label={isLast ? 'Terminer' : 'Question suivante'}
          icon={isLast ? 'checkmark' : 'arrow-forward'}
          iconPosition="right"
          fullWidth
          onPress={goNext}
        />
        {ratedCount > 0 ? <Caption style={styles.saved}>{`Avis enregistrés pendant ce test : ${ratedCount}`}</Caption> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, marginBottom: space.lg },
  progress: { ...type.caption, color: colors.textDim, fontVariant: ['tabular-nums'] },
  progressTrack: { flex: 1, height: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: colors.text },
  question: { ...type.title, color: colors.text, marginTop: space.sm },
  instructions: { marginTop: space.sm },
  list: { gap: space.md, marginTop: space.lg },
  card: { gap: space.sm },
  propTitle: { ...type.micro, color: colors.textFaint, letterSpacing: 1 },
  stance: { ...type.body, color: colors.text },
  ratingRow: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  ratingBtn: {
    flex: 1,
    minHeight: HIT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  ratingBtnSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  ratingBtnFrozen: { opacity: 0.45 },
  frozen: { marginTop: space.md },
  pressed: { opacity: 0.7 },
  ratingLabel: { ...type.caption, fontWeight: '600', color: colors.text },
  ratingLabelSelected: { color: colors.onAccent },
  reveal: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: space.sm, marginTop: space.xs },
  revealName: { ...type.bodyStrong, color: colors.text },
  revealParty: { ...type.caption, color: colors.textDim },
  actions: { gap: space.sm, marginTop: space.xl },
  saved: { textAlign: 'center' },
});
