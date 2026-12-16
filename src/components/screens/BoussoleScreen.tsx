import { router, useLocalSearchParams, useRootNavigationState } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  Avatar,
  Button,
  Caption,
  Card,
  Chip,
  ConfirmSheet,
  Divider,
  EmptyState,
  Screen,
  SectionTitle,
  Segmented,
} from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { COMPASS_SHRINK, computeCompass, MIN_COMPASS_RATINGS, type CompassEntry } from '@/neutrality';
import { useRatings } from '@/state/RatingsProvider';
import { colors, space, type } from '@/theme/tokens';

import { DivergingBar, DivergingLegend } from './Bars';
import { byLabel, formatScore, plural } from './helpers';

type Mode = 'all' | 'blind';

function firstParam(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() !== '' ? s : undefined;
}

/**
 * Onglet Boussole : synthèse des avis privés de l'utilisateur, par candidat.
 * Paramètre facultatif `?filtre=aveugle` (lien depuis la fin du test à l'aveugle).
 */
export function BoussoleScreen() {
  const { content } = useContent();
  const { ratings, clearAll } = useRatings();
  const params = useLocalSearchParams<{ filtre?: string }>();
  const filtreParam = firstParam(params.filtre);

  const [mode, setMode] = useState<Mode>(filtreParam === 'aveugle' ? 'blind' : 'all');
  const [lastParam, setLastParam] = useState(filtreParam);
  if (filtreParam !== lastParam) {
    setLastParam(filtreParam);
    if (filtreParam === 'aveugle') setMode('blind');
  }
  // Le paramètre est consommé (comme dans le fil) : l'onglet reste monté, et un
  // nouveau « Voir ma boussole » doit être vu comme un nouveau changement.
  const navReady = !!useRootNavigationState()?.key;
  useEffect(() => {
    if (filtreParam === undefined || !navReady) return;
    const t = setTimeout(() => {
      try {
        router.setParams({ filtre: undefined });
      } catch {
        // Navigation pas encore prête : le paramètre reste dans l'URL, sans conséquence.
      }
    }, 0);
    return () => clearTimeout(t);
  }, [filtreParam, navReady]);
  const [themeId, setThemeId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const entries = useMemo(
    () => computeCompass(content, ratings, { blindOnly: mode === 'blind', themeId: themeId ?? undefined }),
    [content, ratings, mode, themeId],
  );
  const allEntries = useMemo(() => computeCompass(content, ratings), [content, ratings]);
  const totalAll = allEntries.reduce((s, e) => s + e.total, 0);
  const totalFiltered = entries.reduce((s, e) => s + e.total, 0);
  const themes = useMemo(() => byLabel(content.themes, (t) => t.label), [content.themes]);
  const ranked = entries.filter((e) => e.sufficient);
  const notEnough = entries.filter((e) => !e.sufficient);

  const note = 'Calculé uniquement sur ce téléphone, à partir de vos avis. N’influence jamais l’ordre du fil.';

  if (totalAll === 0) {
    return (
      <Screen title="Boussole" subtitle="Vos avis, candidat par candidat.">
        <EmptyState
          icon="compass-outline"
          title="Aucun avis pour l’instant"
          message="Donnez votre avis sur les propositions dans le fil (D’accord, Pas d’accord, appui long pour Mitigé), ou faites le test à l’aveugle : les propositions y sont présentées sans le nom de leur auteur."
          actionLabel="Faire le test à l’aveugle"
          onAction={() => router.push('/test-aveugle')}
          secondaryActionLabel="Aller au fil"
          onSecondaryAction={() => router.navigate('/')}
        />
        <Caption style={styles.centerNote}>{note}</Caption>
      </Screen>
    );
  }

  return (
    <Screen title="Boussole" subtitle={`${plural(totalAll, 'avis', 'avis')} donné${totalAll > 1 ? 's' : ''} au total.`}>
      <Card style={styles.noteCard}>
        <Text style={styles.noteText}>{note}</Text>
      </Card>

      <Button
        label="Test à l’aveugle"
        icon="eye-off-outline"
        variant="secondary"
        fullWidth
        onPress={() => router.push('/test-aveugle')}
        style={styles.blindButton}
      />

      <SectionTitle>Filtres</SectionTitle>
      <Segmented<Mode>
        accessibilityLabel="Avis pris en compte"
        options={[
          { value: 'all', label: 'Tous les avis' },
          { value: 'blind', label: 'À l’aveugle uniquement' },
        ]}
        value={mode}
        onChange={setMode}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chips}
      >
        <Chip label="Tous les thèmes" selected={themeId === null} onPress={() => setThemeId(null)} />
        {themes.map((t) => (
          <Chip key={t.id} label={t.label} selected={themeId === t.id} onPress={() => setThemeId(t.id)} />
        ))}
      </ScrollView>

      <View style={styles.summaryRow}>
        <Caption style={styles.flex}>
          {totalFiltered === 0
            ? 'Aucun avis ne correspond à ces filtres.'
            : `${plural(totalFiltered, 'avis', 'avis')} pris en compte.`}
        </Caption>
      </View>
      <Caption style={styles.caution}>
        Indicatif : quelques avis sur de courts extraits ne mesurent pas une proximité politique.
      </Caption>
      <DivergingLegend />

      {ranked.length > 0 ? (
        <>
          <SectionTitle style={styles.groupTitle}>{`Au moins ${MIN_COMPASS_RATINGS} avis`}</SectionTitle>
          <Card flush>
            {ranked.map((e, i) => (
              <CompassRow key={e.candidate.id} entry={e} first={i === 0} />
            ))}
          </Card>
        </>
      ) : null}

      {notEnough.length > 0 ? (
        <>
          <SectionTitle style={styles.groupTitle}>Pas assez d’avis</SectionTitle>
          <Caption style={styles.groupIntro}>
            {`Moins de ${MIN_COMPASS_RATINGS} avis : pas de score, ordre alphabétique.`}
          </Caption>
          <Card flush>
            {notEnough.map((e, i) => (
              <CompassRow key={e.candidate.id} entry={e} first={i === 0} />
            ))}
          </Card>
        </>
      ) : null}

      <Caption style={styles.explain}>
        {`Score = (d’accord − pas d’accord) ÷ nombre d’avis, de −100 à +100, affiché à partir de ${MIN_COMPASS_RATINGS} avis. ` +
          `Classement : (d’accord − pas d’accord) ÷ (nombre d’avis + ${COMPASS_SHRINK}), pour qu’un candidat noté une ou deux fois ne passe pas devant un candidat noté souvent. ` +
          'Ce classement ne reflète que vos avis sur les extraits vus.'}
      </Caption>

      <Button
        label="Effacer mes avis"
        icon="trash-outline"
        variant="ghost"
        onPress={() => setConfirmClear(true)}
        style={styles.clear}
      />

      <ConfirmSheet
        visible={confirmClear}
        title="Effacer tous vos avis ?"
        message="Tous les avis enregistrés sur ce téléphone, y compris ceux du test à l’aveugle, seront supprimés. Cette action est définitive."
        confirmLabel="Effacer"
        onConfirm={() => {
          clearAll();
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </Screen>
  );
}

function CompassRow({ entry: e, first }: { entry: CompassEntry; first: boolean }) {
  const scoreLabel = e.sufficient ? formatScore(e.score) : '—';
  const countLabel = plural(e.total, 'avis', 'avis');
  const a11y =
    e.total === 0
      ? `${e.candidate.name}, ${e.candidate.party} : aucun avis`
      : `${e.candidate.name}, ${e.candidate.party} : ${e.agree} d’accord, ${e.neutral} mitigé, ${e.disagree} pas d’accord, ` +
        (e.sufficient ? `score ${scoreLabel} sur ${countLabel}` : `${countLabel}, pas assez d’avis pour un score`);
  return (
    <View>
      {first ? null : <Divider />}
      <View style={styles.entry} accessible accessibilityLabel={a11y}>
        <View style={styles.entryHeader}>
          <Avatar name={e.candidate.name} size={36} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {e.candidate.name}
            </Text>
            <Text style={styles.party} numberOfLines={1}>
              {e.candidate.party}
            </Text>
          </View>
          <View style={styles.scoreBox}>
            <Text style={[styles.score, !e.sufficient && styles.scoreMuted]}>{scoreLabel}</Text>
            <Text style={styles.scoreCount}>{e.sufficient ? countLabel : 'pas assez d’avis'}</Text>
          </View>
        </View>
        <DivergingBar agree={e.agree} neutral={e.neutral} disagree={e.disagree} />
        <Text style={styles.counts}>
          {e.total === 0
            ? 'Aucun avis'
            : `${e.agree} d’accord · ${e.neutral} mitigé${e.neutral > 1 ? 's' : ''} · ${e.disagree} pas d’accord`}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centerNote: { textAlign: 'center', marginHorizontal: space.xl },
  noteCard: { marginBottom: space.md },
  noteText: { ...type.callout, color: colors.textDim },
  blindButton: { marginBottom: space.xl },
  chipsScroll: { marginTop: space.md, marginHorizontal: -space.lg },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  summaryRow: { flexDirection: 'row', marginTop: space.lg, marginBottom: space.sm },
  caution: { marginBottom: space.sm },
  groupTitle: { marginTop: space.lg, marginBottom: space.sm },
  groupIntro: { marginBottom: space.sm },
  scoreBox: { alignItems: 'flex-end', minWidth: 64 },
  scoreMuted: { color: colors.textFaint },
  scoreCount: { ...type.micro, color: colors.textDim },
  entry: { paddingVertical: space.md, gap: space.sm },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  name: { ...type.bodyStrong, color: colors.text },
  party: { ...type.caption, color: colors.textDim },
  score: { ...type.headline, color: colors.text, textAlign: 'right', fontVariant: ['tabular-nums'] },
  counts: { ...type.caption, color: colors.textDim },
  explain: { marginTop: space.md },
  clear: { marginTop: space.xl, alignSelf: 'center' },
});
