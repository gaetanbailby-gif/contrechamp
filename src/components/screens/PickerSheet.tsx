import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/ui';
import { colors, HIT, radius, space, type } from '@/theme/tokens';

import { matchesSearch } from './helpers';
import { TextField } from './TextField';

export interface PickerItem {
  id: string;
  label: string;
  description?: string;
}

export interface PickerSheetProps {
  visible: boolean;
  title: string;
  items: readonly PickerItem[];
  selectedId?: string | null;
  onSelect(id: string): void;
  onClose(): void;
  /** Affiche un champ de recherche (insensible aux accents). */
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
}

/** Liste de choix dans une feuille, avec recherche facultative. */
export function PickerSheet({
  visible,
  title,
  items,
  selectedId,
  onSelect,
  onClose,
  searchable = false,
  searchPlaceholder = 'Rechercher',
  emptyLabel = 'Aucun résultat.',
}: PickerSheetProps) {
  const [query, setQuery] = useState('');
  const filtered = searchable && query.trim() !== '' ? items.filter((i) => matchesSearch(`${i.label} ${i.description ?? ''}`, query)) : items;

  const close = () => {
    setQuery('');
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={close} title={title} scroll={false}>
      {searchable ? (
        <TextField
          label="Recherche"
          value={query}
          onChangeText={setQuery}
          placeholder={searchPlaceholder}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={styles.search}
        />
      ) : null}
      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        indicatorStyle="white"
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={<Text style={styles.empty}>{emptyLabel}</Text>}
        renderItem={({ item }) => {
          const selected = item.id === selectedId;
          return (
            <Pressable
              onPress={() => {
                setQuery('');
                onSelect(item.id);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={item.description ? `${item.label}, ${item.description}` : item.label}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.texts}>
                <Text style={styles.label}>{item.label}</Text>
                {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
              </View>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.text} /> : null}
            </Pressable>
          );
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { marginBottom: space.sm },
  list: { maxHeight: 420 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  row: { minHeight: HIT + 8, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.6 },
  texts: { flex: 1, gap: space.xxs },
  label: { ...type.body, color: colors.text },
  description: { ...type.caption, color: colors.textDim },
  empty: { ...type.callout, color: colors.textDim, paddingVertical: space.lg },
});

/** Bouton « champ de sélection » qui ouvre un PickerSheet. */
export function SelectField({
  label,
  value,
  placeholder,
  onPress,
  error,
}: {
  label: string;
  value?: string | null;
  placeholder: string;
  onPress(): void;
  error?: string | null;
}) {
  return (
    <View style={selectStyles.root}>
      <Text style={selectStyles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value ?? placeholder}`}
        style={({ pressed }) => [selectStyles.box, error ? selectStyles.boxError : null, pressed && styles.pressed]}
      >
        <Text style={[selectStyles.value, !value && selectStyles.placeholder]} numberOfLines={2}>
          {value ?? placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.textDim} />
      </Pressable>
      {error ? <Text style={selectStyles.error}>{error}</Text> : null}
    </View>
  );
}

const selectStyles = StyleSheet.create({
  root: { gap: space.xs },
  label: { ...type.caption, color: colors.textDim },
  box: {
    minHeight: HIT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  boxError: { borderColor: colors.signal },
  value: { ...type.body, color: colors.text, flex: 1 },
  placeholder: { color: colors.textFaint },
  error: { ...type.caption, color: colors.signal },
});
