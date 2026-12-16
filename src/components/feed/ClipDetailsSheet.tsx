import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Divider, SectionTitle, Sheet } from '@/components/ui';
import { isUserClip } from '@/data/merge';
import { colors, HIT, radius, space, type } from '@/theme/tokens';
import type { Candidate, Position, Topic } from '@/types/content';

import { CandidateLine, frenchSpacing, sourceLine } from './SlideOverlay';

export interface ClipDetailsSheetProps {
  visible: boolean;
  onClose(): void;
  topic: Topic;
  themeLabel: string;
  candidate: Candidate;
  position: Position;
  clipIndex: number;
  onSelectClip(index: number): void;
  onOpenOriginal(url: string): void;
}

const SOURCE_TYPE_LABEL: Record<string, string> = {
  official: 'Compte officiel',
  interview: 'Interview',
  debate: 'Débat',
  speech: 'Discours',
  program: 'Programme',
  other: 'Autre',
};

/** Feuille « Détails » : question, contexte, position, résumé, citation, source, autres extraits. */
export function ClipDetailsSheet({
  visible,
  onClose,
  topic,
  themeLabel,
  candidate,
  position,
  clipIndex,
  onSelectClip,
  onOpenOriginal,
}: ClipDetailsSheetProps) {
  const clip = position.clips[Math.min(clipIndex, position.clips.length - 1)];
  if (!clip) return null;

  return (
    <Sheet visible={visible} onClose={onClose} title="Détails de l’extrait">
      <Text style={styles.theme}>{themeLabel.toUpperCase()}</Text>
      <Text style={styles.question}>{frenchSpacing(topic.question)}</Text>
      {topic.context ? <Text style={styles.context}>{topic.context}</Text> : null}

      <Divider spacing={space.lg} />
      <CandidateLine candidate={candidate} size={36} />

      <SectionTitle>Position en une phrase</SectionTitle>
      <Text style={styles.body}>{position.stance}</Text>

      <SectionTitle>Résumé de l’extrait</SectionTitle>
      <Text style={styles.body}>{clip.summary}</Text>
      {clip.verified === false || isUserClip(clip) ? (
        <View style={styles.badges}>
          {clip.verified === false ? <Badge label="Non vérifié" variant="signal" icon="alert-circle" /> : null}
          {isUserClip(clip) ? <Badge label="Ajout personnel" icon="person-outline" /> : null}
        </View>
      ) : null}
      {clip.verified === false ? (
        <Text style={styles.note}>
          Résumé et bornes produits automatiquement, sans relecture humaine. Vérifiez avec la source originale.
        </Text>
      ) : null}

      {clip.quote ? (
        <>
          <SectionTitle>Citation</SectionTitle>
          <View style={styles.quoteBox}>
            <Text style={styles.quote}>« {clip.quote} »</Text>
          </View>
        </>
      ) : null}

      <SectionTitle>Source</SectionTitle>
      <Text style={styles.sourceTitle}>{clip.sourceTitle}</Text>
      <Text style={styles.sourceMeta}>
        {sourceLine(clip)}
        {SOURCE_TYPE_LABEL[clip.sourceType] ? ` · ${SOURCE_TYPE_LABEL[clip.sourceType]}` : ''}
      </Text>
      <Button
        label="Ouvrir l’original"
        icon="open-outline"
        variant="secondary"
        size="sm"
        onPress={() => onOpenOriginal(clip.url)}
        accessibilityHint={clip.url}
        style={styles.openBtn}
      />

      {position.clips.length > 1 ? (
        <>
          <SectionTitle>{`Extraits de ${candidate.name} sur cette question (${position.clips.length})`}</SectionTitle>
          <View style={styles.list}>
            {position.clips.map((c, i) => {
              const selected = i === clipIndex;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => onSelectClip(i)}
                  accessibilityRole="button"
                  accessibilityLabel={`Extrait ${i + 1} : ${c.sourceName}`}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [styles.item, selected && styles.itemSelected, pressed && styles.pressed]}
                >
                  <Text style={[styles.itemIndex, selected && styles.itemIndexSelected]}>{i + 1}</Text>
                  <View style={styles.itemTexts}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {c.summary}
                    </Text>
                    <Text style={styles.itemMeta} numberOfLines={1}>
                      {sourceLine(c)}
                    </Text>
                  </View>
                  {selected ? (
                    <Ionicons name="play-circle" size={22} color={colors.text} />
                  ) : (
                    <Ionicons name="play-circle-outline" size={22} color={colors.textFaint} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  theme: { ...type.micro, color: colors.textFaint, letterSpacing: 1.1 },
  question: { ...type.title, color: colors.text, marginTop: space.xs },
  context: { ...type.callout, color: colors.textDim, marginTop: space.sm },
  body: { ...type.body, color: colors.text },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  note: { ...type.caption, color: colors.textDim, marginTop: space.sm },
  quoteBox: {
    borderLeftWidth: 2,
    borderLeftColor: colors.borderStrong,
    paddingLeft: space.md,
    paddingVertical: space.xs,
  },
  quote: { ...type.body, fontStyle: 'italic', color: colors.text },
  sourceTitle: { ...type.bodyStrong, color: colors.text },
  sourceMeta: { ...type.caption, color: colors.textDim, marginTop: space.xxs },
  openBtn: { marginTop: space.md },
  list: { gap: space.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: HIT + 12,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  itemSelected: { borderColor: colors.borderStrong },
  pressed: { opacity: 0.7 },
  itemIndex: {
    ...type.caption,
    fontWeight: '700',
    color: colors.textDim,
    width: 24,
    height: 24,
    lineHeight: 24,
    textAlign: 'center',
    borderRadius: 12,
    backgroundColor: colors.surfacePressed,
    overflow: 'hidden',
  },
  itemIndexSelected: { backgroundColor: colors.accent, color: colors.onAccent },
  itemTexts: { flex: 1, gap: 2 },
  itemTitle: { ...type.callout, color: colors.text },
  itemMeta: { ...type.caption, color: colors.textFaint },
});
