import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Caption, EmptyState, Screen, Toggle } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { useSettings } from '@/state/SettingsProvider';
import { colors, HIT, radius, space, type } from '@/theme/tokens';
import type { Theme, Topic } from '@/types/content';

import { byLabel, displayableTopics, isThemeEnabled, matchesSearch, plural, toggleThemeFilter } from './helpers';
import { TextField } from './TextField';

interface QuestionItem {
  topic: Topic;
  candidateCount: number;
  themeLabel: string;
}

interface ThemeItem {
  theme: Theme;
  questions: QuestionItem[];
}

function openTopic(topicId: string) {
  router.navigate({ pathname: '/', params: { topic: topicId } });
}

/** Onglet Thèmes : explorer les questions par thème, choisir les thèmes du fil. */
export function ThemesScreen() {
  const { content, status } = useContent();
  const { settings, update } = useSettings();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  const themeItems = useMemo<ThemeItem[]>(() => {
    const labelById = new Map(content.themes.map((t) => [t.id, t.label]));
    const byTheme = new Map<string, QuestionItem[]>();
    for (const { topic, positions } of displayableTopics(content)) {
      const list = byTheme.get(topic.themeId) ?? [];
      list.push({ topic, candidateCount: positions.length, themeLabel: labelById.get(topic.themeId) ?? '' });
      byTheme.set(topic.themeId, list);
    }
    return byLabel(content.themes, (t) => t.label).map((theme) => ({
      theme,
      questions: byLabel(byTheme.get(theme.id) ?? [], (q) => q.topic.question),
    }));
  }, [content]);

  const allIds = useMemo(() => themeItems.map((t) => t.theme.id), [themeItems]);
  const filter = settings.themeFilter;
  const enabledCount = allIds.filter((id) => isThemeEnabled(filter, id)).length;

  const searchResults = useMemo(() => {
    if (query.trim() === '') return null;
    return themeItems
      .flatMap((t) => t.questions)
      .filter((q) => matchesSearch(`${q.topic.question} ${q.themeLabel} ${(q.topic.keywords ?? []).join(' ')}`, query));
  }, [themeItems, query]);

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const header = (
    <View style={styles.headerBlock}>
      <TextField
        label="Rechercher une question"
        value={query}
        onChangeText={setQuery}
        placeholder="Ex. retraite, logement, Europe…"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {searchResults === null ? (
        <View style={styles.filterInfo}>
          <Caption style={styles.flex}>
            {filter.length === 0
              ? 'Tous les thèmes sont dans votre fil.'
              : `${enabledCount} thème${enabledCount > 1 ? 's' : ''} sur ${allIds.length} dans votre fil.`}
          </Caption>
          {filter.length > 0 ? (
            <Button label="Tout inclure" size="sm" variant="ghost" onPress={() => update({ themeFilter: [] })} />
          ) : null}
        </View>
      ) : (
        <Caption>{plural(searchResults.length, 'question trouvée', 'questions trouvées')}</Caption>
      )}
    </View>
  );

  if (status === 'loading' && content.topics.length === 0) {
    return (
      <Screen title="Thèmes" scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  if (searchResults !== null) {
    return (
      <Screen title="Thèmes" scroll={false}>
        <FlatList
          data={searchResults}
          keyExtractor={(q) => q.topic.id}
          ListHeaderComponent={header}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          indicatorStyle="white"
          ItemSeparatorComponent={Separator}
          ListEmptyComponent={
            <EmptyState icon="search-outline" title="Aucune question trouvée" message="Essayez un autre mot-clé." />
          }
          renderItem={({ item }) => <QuestionRow item={item} showTheme />}
        />
      </Screen>
    );
  }

  return (
    <Screen title="Thèmes" subtitle="Toutes les questions, classées par thème." scroll={false}>
      <FlatList
        data={themeItems}
        keyExtractor={(t) => t.theme.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        indicatorStyle="white"
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        ListEmptyComponent={<EmptyState title="Aucun thème" message="Le contenu ne contient encore aucun thème." />}
        renderItem={({ item }) => {
          const enabled = isThemeEnabled(filter, item.theme.id);
          const isOpen = expanded.has(item.theme.id);
          const count = item.questions.length;
          return (
            <View style={styles.card}>
              <View style={styles.themeRow}>
                <Pressable
                  onPress={() => toggleExpanded(item.theme.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                  accessibilityLabel={`${item.theme.label}, ${plural(count, 'question')}`}
                  accessibilityHint={isOpen ? 'Masquer les questions' : 'Afficher les questions'}
                  style={({ pressed }) => [styles.themeMain, pressed && styles.pressed]}
                >
                  <Ionicons name={isOpen ? 'chevron-down' : 'chevron-forward'} size={18} color={colors.textDim} />
                  <View style={styles.flex}>
                    <Text style={styles.themeLabel}>{item.theme.label}</Text>
                    <Text style={styles.themeCount}>{plural(count, 'question')}</Text>
                  </View>
                </Pressable>
                <View style={styles.toggleWrap}>
                  <Text style={styles.toggleLabel}>Dans mon fil</Text>
                  <Toggle
                    value={enabled}
                    disabled={enabled && enabledCount <= 1}
                    accessibilityLabel={`${item.theme.label} dans mon fil`}
                    onValueChange={(v) => update({ themeFilter: toggleThemeFilter(filter, allIds, item.theme.id, v) })}
                  />
                </View>
              </View>
              {isOpen ? (
                <View style={styles.questions}>
                  {count === 0 ? (
                    <Text style={styles.noQuestion}>Aucune question illustrée pour ce thème à ce jour.</Text>
                  ) : (
                    item.questions.map((q) => (
                      <View key={q.topic.id}>
                        <Separator />
                        <QuestionRow item={q} />
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.sep} />;
}

function QuestionRow({ item, showTheme = false }: { item: QuestionItem; showTheme?: boolean }) {
  const label = plural(item.candidateCount, 'candidat');
  return (
    <Pressable
      onPress={() => openTopic(item.topic.id)}
      accessibilityRole="button"
      accessibilityLabel={`${item.topic.question}, ${label}`}
      accessibilityHint="Ouvre cette question dans le fil"
      style={({ pressed }) => [styles.questionRow, showTheme && styles.questionRowStandalone, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        {showTheme ? <Text style={styles.questionTheme}>{item.themeLabel}</Text> : null}
        <Text style={styles.question}>{item.topic.question}</Text>
        <Text style={styles.questionMeta}>{label}</Text>
      </View>
      <Ionicons name="play-circle-outline" size={22} color={colors.textDim} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingBottom: space.xxl },
  headerBlock: { gap: space.sm, marginBottom: space.lg },
  filterInfo: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 36 },
  gap: { height: space.sm },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  themeRow: { flexDirection: 'row', alignItems: 'center', paddingRight: space.md },
  themeMain: {
    flex: 1,
    minHeight: HIT + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.md,
    paddingVertical: space.sm,
  },
  pressed: { opacity: 0.6 },
  themeLabel: { ...type.bodyStrong, color: colors.text },
  themeCount: { ...type.caption, color: colors.textDim },
  toggleWrap: { alignItems: 'center', gap: space.xxs },
  toggleLabel: { ...type.micro, color: colors.textFaint },
  questions: { paddingHorizontal: space.md, paddingBottom: space.xs },
  noQuestion: { ...type.callout, color: colors.textDim, paddingVertical: space.md },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  questionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: HIT },
  questionRowStandalone: { paddingHorizontal: space.xs },
  questionTheme: { ...type.micro, color: colors.textFaint, letterSpacing: 0.6, marginBottom: space.xxs },
  question: { ...type.body, color: colors.text },
  questionMeta: { ...type.caption, color: colors.textDim, marginTop: space.xxs },
});
