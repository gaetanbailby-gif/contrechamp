import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar, Badge, Button, Caption, Card, Divider, IconButton, Screen, SectionTitle } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { formatDateFr, formatDuration } from '@/lib/format';
import { buildFeed, computeBalance } from '@/neutrality';
import { useDailySeed } from '@/state/session';
import { useSettings } from '@/state/SettingsProvider';
import { colors, HIT, space, type } from '@/theme/tokens';

import { MeterBar } from './Bars';
import { byLabel, plural, statusLabel } from './helpers';
import { Markdown } from './Markdown';

/** Les 8 engagements de neutralité (ARCHITECTURE §1.1), en français simple. */
export const COMMITMENTS: readonly { title: string; text: string }[] = [
  {
    title: 'Aucun algorithme de recommandation',
    text: 'Rien n’est classé selon les vues, les likes ou vos avis. Vos avis ne modifient jamais le fil.',
  },
  {
    title: 'Un ordre que vous choisissez',
    text: 'Questions récentes, par thème ou tirées au sort chaque jour : l’ordre est toujours expliqué.',
  },
  {
    title: 'Le premier candidat tourne',
    text: 'Pour chaque question, le candidat montré en premier est choisi pour que chacun ouvre à peu près autant de questions. Un candidat retiré n’ouvre une question que si aucun autre n’y a d’extrait.',
  },
  {
    title: 'Pas de deuxième place fixe',
    text: 'Les autres candidats ayant un extrait suivent dans un ordre mélangé chaque jour (les candidats retirés en dernier). Ceux sans extrait sont nommés à la fin, par ordre alphabétique, sur une carte neutre commune.',
  },
  {
    title: 'Un seul écran par candidat',
    text: 'Par question, chaque candidat a un seul écran, quel que soit le nombre d’extraits disponibles.',
  },
  {
    title: 'Le même traitement visuel',
    text: 'Interface en noir et blanc, sans couleur de parti ni photo : les mêmes initiales sur fond gris pour tous.',
  },
  {
    title: 'Tout est mesuré et affiché',
    text: 'Cet écran montre l’équilibre entre candidats et signale les déséquilibres. La méthode est publiée ci-dessous.',
  },
  {
    title: 'Vos données restent ici',
    text: 'Avis, réglages et ajouts restent sur ce téléphone. Aucun compte, aucune mesure d’audience.',
  },
];

const SOURCE_LABELS = {
  remote: 'Serveur de données (à jour)',
  cache: 'Copie enregistrée sur ce téléphone',
  demo: 'Données de démonstration intégrées à l’app',
} as const;

/** Onglet Transparence : engagements, équilibre du fil du jour, méthode, données, candidats. */
export function TransparenceScreen() {
  const { content, baseContent, status, source, error, reload } = useContent();
  const { settings } = useSettings();
  // Même graine partagée que le fil : les « en tête » décrivent le fil affiché.
  const seed = useDailySeed();
  const [reloading, setReloading] = useState(false);

  const { topicOrder, themeFilter, showEmptyPositions } = settings;
  const feed = useMemo(
    () => buildFeed(content, { order: topicOrder, seed, themeFilter, showEmptyPositions }),
    [content, topicOrder, seed, themeFilter, showEmptyPositions],
  );
  const balance = useMemo(() => computeBalance(content, feed), [content, feed]);
  const maxSeconds = Math.max(1, ...balance.perCandidate.map((s) => s.totalSeconds));
  const maxLeads = Math.max(1, ...balance.perCandidate.map((s) => s.leadCount));
  const clipCount = useMemo(
    () => baseContent.topics.reduce((n, t) => n + t.positions.reduce((m, p) => m + p.clips.length, 0), 0),
    [baseContent],
  );
  const candidates = useMemo(() => byLabel(content.candidates, (c) => c.name), [content.candidates]);

  const onReload = async () => {
    setReloading(true);
    try {
      await reload();
    } finally {
      setReloading(false);
    }
  };

  return (
    <Screen
      title="Transparence"
      subtitle="Ce que fait l’app, ce qu’elle ne fait pas, et comment elle se mesure."
      headerRight={
        <IconButton icon="settings-outline" accessibilityLabel="Réglages" variant="surface" onPress={() => router.push('/reglages')} />
      }
    >
      <SectionTitle style={styles.section}>Nos engagements</SectionTitle>
      <Card flush>
        {COMMITMENTS.map((c, i) => (
          <View key={c.title}>
            {i > 0 ? <Divider inset={18 + space.md} /> : null}
            <View style={styles.commitment}>
              <Text style={styles.commitmentNumber}>{i + 1}</Text>
              <View style={styles.flex}>
                <Text style={styles.commitmentTitle}>{c.title}</Text>
                <Text style={styles.commitmentText}>{c.text}</Text>
              </View>
            </View>
          </View>
        ))}
      </Card>

      <SectionTitle style={styles.section}>Équilibre aujourd’hui</SectionTitle>
      <Caption style={styles.sectionIntro}>
        {`Calculé sur votre fil du jour (${plural(balance.topicCount, 'question')}, avec vos réglages actuels${
          themeFilter.length > 0 ? ', limité aux thèmes choisis' : ''
        }). « En tête » = candidat montré en premier sur une question. Les candidats retirés ne comptent pas dans les écarts signalés.`}
      </Caption>
      {balance.warnings.length > 0 ? (
        <Card style={styles.warnings}>
          {balance.warnings.map((w) => (
            <View key={w} style={styles.warningRow}>
              <Ionicons name="alert-circle-outline" size={18} color={colors.signal} />
              <Text style={styles.warningText}>{w}</Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Card flush>
        {balance.perCandidate.length === 0 ? (
          <Text style={styles.emptyText}>Aucun candidat dans les données.</Text>
        ) : (
          balance.perCandidate.map((s, i) => (
            <View key={s.candidate.id}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.stat}>
                <View style={styles.statHeader}>
                  <Avatar name={s.candidate.name} size={32} />
                  <View style={styles.flex}>
                    <Text style={styles.statName} numberOfLines={1}>
                      {s.candidate.name}
                    </Text>
                    <Text style={styles.statParty} numberOfLines={1}>
                      {s.candidate.party}
                    </Text>
                  </View>
                  {s.candidate.status === 'withdrawn' ? <Badge label={statusLabel('withdrawn')} /> : null}
                </View>
                <StatLine
                  label="Questions couvertes"
                  value={`${s.topicsCovered} / ${balance.topicCount}`}
                  amount={s.topicsCovered}
                  max={Math.max(1, balance.topicCount)}
                />
                <StatLine
                  label="Durée totale des extraits"
                  value={formatDuration(s.totalSeconds)}
                  amount={s.totalSeconds}
                  max={maxSeconds}
                />
                <StatLine label="Fois en tête aujourd’hui" value={String(s.leadCount)} amount={s.leadCount} max={maxLeads} />
              </View>
            </View>
          ))
        )}
      </Card>

      <SectionTitle style={styles.section}>Méthodologie</SectionTitle>
      <Card>
        {content.meta.methodology ? (
          <Markdown source={content.meta.methodology} />
        ) : (
          <Text style={styles.emptyText}>La méthodologie n’est pas fournie par ce jeu de données.</Text>
        )}
      </Card>

      <SectionTitle style={styles.section}>Données</SectionTitle>
      <Card style={styles.dataCard}>
        {content.meta.demo ? <Badge label="Démo — candidats fictifs" variant="signal" /> : null}
        <DataRow label="Jeu de données" value={content.meta.title} />
        <DataRow label="Source" value={status === 'loading' ? 'Chargement…' : SOURCE_LABELS[source]} />
        <DataRow label="Généré le" value={content.meta.generatedAt ? formatDateFr(content.meta.generatedAt) : '—'} />
        <DataRow label="Contenu" value={`${plural(baseContent.topics.length, 'question')} · ${plural(clipCount, 'extrait')}`} />
        {error ? <Text style={styles.errorText}>{`Dernier chargement distant : ${error}`}</Text> : null}
        {(content.meta.notices ?? []).map((n) => (
          <View key={n} style={styles.warningRow}>
            <Ionicons name="information-circle-outline" size={18} color={colors.textDim} />
            <Text style={styles.noticeText}>{n}</Text>
          </View>
        ))}
        <Button
          label="Recharger"
          icon="refresh"
          variant="secondary"
          size="sm"
          loading={reloading || status === 'loading'}
          onPress={() => void onReload()}
        />
      </Card>

      <SectionTitle style={styles.section}>Candidats</SectionTitle>
      <Card flush>
        {candidates.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider inset={40 + space.md} /> : null}
            <Pressable
              onPress={() => router.push({ pathname: '/candidat/[id]', params: { id: c.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}, ${c.party}, ${statusLabel(c.status)}`}
              accessibilityHint="Ouvre la fiche du candidat"
              style={({ pressed }) => [styles.candidateRow, pressed && styles.pressed]}
            >
              <Avatar name={c.name} size={40} />
              <View style={styles.flex}>
                <Text style={styles.statName} numberOfLines={1}>
                  {c.name}
                </Text>
                <Text style={styles.statParty} numberOfLines={1}>
                  {c.party}
                </Text>
              </View>
              <Text style={styles.status}>{statusLabel(c.status)}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
            </Pressable>
          </View>
        ))}
      </Card>

      <View style={styles.footerActions}>
        <Button label="Ajouter une vidéo" icon="add" variant="secondary" fullWidth onPress={() => router.push('/ajouter')} />
        <Button label="Réglages" icon="settings-outline" variant="ghost" fullWidth onPress={() => router.push('/reglages')} />
      </View>
    </Screen>
  );
}

function StatLine({ label, value, amount, max }: { label: string; value: string; amount: number; max: number }) {
  return (
    <View style={styles.statLine} accessible accessibilityLabel={`${label} : ${value}`}>
      <View style={styles.statLineText}>
        <Text style={styles.statLabel}>{label}</Text>
        <Text style={styles.statValue}>{value}</Text>
      </View>
      <MeterBar value={amount} max={max} />
    </View>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.dataValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { marginTop: space.xl, marginBottom: space.sm },
  sectionIntro: { marginBottom: space.sm },
  commitment: { flexDirection: 'row', gap: space.md, paddingVertical: space.md },
  commitmentNumber: { ...type.headline, color: colors.textFaint, width: 18, fontVariant: ['tabular-nums'] },
  commitmentTitle: { ...type.bodyStrong, color: colors.text },
  commitmentText: { ...type.callout, color: colors.textDim, marginTop: space.xxs },
  warnings: { gap: space.sm, marginBottom: space.sm },
  warningRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  warningText: { ...type.callout, color: colors.text, flex: 1 },
  noticeText: { ...type.callout, color: colors.textDim, flex: 1 },
  emptyText: { ...type.callout, color: colors.textDim, paddingVertical: space.lg },
  stat: { paddingVertical: space.md, gap: space.sm },
  statHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statName: { ...type.bodyStrong, color: colors.text },
  statParty: { ...type.caption, color: colors.textDim },
  statLine: { gap: space.xs },
  statLineText: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  statLabel: { ...type.caption, color: colors.textDim },
  statValue: { ...type.caption, color: colors.text, fontVariant: ['tabular-nums'] },
  dataCard: { gap: space.md },
  dataRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  dataLabel: { ...type.callout, color: colors.textDim },
  dataValue: { ...type.callout, color: colors.text, flex: 1, textAlign: 'right' },
  errorText: { ...type.caption, color: colors.textDim },
  candidateRow: {
    minHeight: HIT + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  pressed: { opacity: 0.6 },
  status: { ...type.caption, color: colors.textDim },
  footerActions: { gap: space.sm, marginTop: space.xl },
});
