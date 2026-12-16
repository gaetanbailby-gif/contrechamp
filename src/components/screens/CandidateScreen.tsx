import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { openInBrowser } from '@/components/player';
import { Avatar, Badge, Caption, Card, Chip, Divider, EmptyState, Screen, SectionTitle } from '@/components/ui';
import type { IconName } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { colors, HIT, space, type } from '@/theme/tokens';
import type { Candidate, Position, Topic } from '@/types/content';

import { displayableTopics, plural, statusLabel } from './helpers';

const SOCIALS: readonly { key: keyof NonNullable<Candidate['socials']>; label: string; icon: IconName }[] = [
  { key: 'youtube', label: 'YouTube', icon: 'logo-youtube' },
  { key: 'tiktok', label: 'TikTok', icon: 'logo-tiktok' },
  { key: 'instagram', label: 'Instagram', icon: 'logo-instagram' },
  { key: 'facebook', label: 'Facebook', icon: 'logo-facebook' },
  { key: 'x', label: 'X', icon: 'logo-twitter' },
];

interface Row {
  topic: Topic;
  position: Position;
  themeLabel: string;
}

/** Fiche candidat : identité, liens officiels, questions où il/elle s'exprime. */
export function CandidateScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { content, status } = useContent();
  const candidate = content.candidates.find((c) => c.id === id);

  const { rows, missing } = useMemo(() => {
    const labels = new Map(content.themes.map((t) => [t.id, t.label]));
    const all = displayableTopics(content);
    const out: Row[] = [];
    for (const { topic, positions } of all) {
      const position = positions.find((p) => p.candidateId === id);
      if (position) out.push({ topic, position, themeLabel: labels.get(topic.themeId) ?? '' });
    }
    out.sort((a, b) => a.themeLabel.localeCompare(b.themeLabel, 'fr') || a.topic.question.localeCompare(b.topic.question, 'fr'));
    return { rows: out, missing: all.length - out.length };
  }, [content, id]);

  if (!candidate) {
    if (status === 'loading') {
      return (
        <Screen scroll={false} edges={['bottom']}>
          <View style={styles.center}>
            <ActivityIndicator color={colors.text} />
          </View>
        </Screen>
      );
    }
    return (
      <Screen scroll={false} edges={['bottom']}>
        <Stack.Screen options={{ title: 'Candidat' }} />
        <EmptyState
          style={styles.center}
          icon="person-outline"
          title="Candidat introuvable"
          message="Cette fiche n’existe pas ou plus dans les données actuelles."
          actionLabel="Voir la liste des candidats"
          onAction={() => router.navigate('/transparence')}
        />
      </Screen>
    );
  }

  const links: { label: string; url: string; icon: IconName }[] = [];
  if (candidate.website) links.push({ label: 'Site officiel', url: candidate.website, icon: 'globe-outline' });
  for (const s of SOCIALS) {
    const url = candidate.socials?.[s.key];
    if (url) links.push({ label: s.label, url, icon: s.icon });
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: candidate.name }} />
      <View style={styles.header}>
        <Avatar name={candidate.name} size={72} />
        <View style={styles.flex}>
          <Text style={styles.name} accessibilityRole="header">
            {candidate.name}
          </Text>
          <Text style={styles.party}>{`${candidate.party} (${candidate.partyShort})`}</Text>
          <Badge label={statusLabel(candidate.status)} style={styles.badge} />
        </View>
      </View>

      <SectionTitle style={styles.section}>Liens officiels</SectionTitle>
      {links.length === 0 ? (
        <Caption>Aucun lien officiel renseigné dans les données.</Caption>
      ) : (
        <Card flush>
          {links.map((l, i) => (
            <View key={l.url}>
              {i > 0 ? <Divider inset={20 + space.md} /> : null}
              <Pressable
                onPress={() => void openInBrowser(l.url)}
                accessibilityRole="link"
                accessibilityLabel={`${l.label}, ouvre le navigateur`}
                style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
              >
                <Ionicons name={l.icon} size={20} color={colors.textDim} />
                <View style={styles.flex}>
                  <Text style={styles.linkLabel}>{l.label}</Text>
                  <Text style={styles.linkUrl} numberOfLines={1}>
                    {l.url.replace(/^https?:\/\/(www\.)?/, '')}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={18} color={colors.textFaint} />
              </Pressable>
            </View>
          ))}
        </Card>
      )}

      <SectionTitle style={styles.section}>{`Questions où ${candidate.name} s’exprime`}</SectionTitle>
      <Caption style={styles.intro}>
        {`${plural(rows.length, 'question')} avec au moins un extrait. Aucune intervention trouvée à ce jour sur ${plural(missing, 'autre question', 'autres questions')} dans les sources analysées.`}
      </Caption>
      {rows.length === 0 ? null : (
        <Card flush>
          {rows.map((r, i) => (
            <View key={r.topic.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable
                onPress={() => router.navigate({ pathname: '/', params: { topic: r.topic.id, candidate: candidate.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${r.topic.question}. ${r.position.stance}. ${plural(r.position.clips.length, 'extrait')}`}
                accessibilityHint="Ouvre le fil sur cette question et ce candidat"
                style={({ pressed }) => [styles.topicRow, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  {r.themeLabel ? <Chip label={r.themeLabel} size="sm" /> : null}
                  <Text style={styles.question}>{r.topic.question}</Text>
                  <Text style={styles.stance}>{r.position.stance}</Text>
                  <Text style={styles.meta}>{plural(r.position.clips.length, 'extrait')}</Text>
                </View>
                <Ionicons name="play-circle-outline" size={22} color={colors.textDim} />
              </Pressable>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginTop: space.lg },
  name: { ...type.title, color: colors.text },
  party: { ...type.callout, color: colors.textDim, marginTop: space.xxs },
  badge: { marginTop: space.sm, alignSelf: 'flex-start' },
  section: { marginTop: space.xl, marginBottom: space.sm },
  intro: { marginBottom: space.sm },
  linkRow: { minHeight: HIT + 8, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  pressed: { opacity: 0.6 },
  linkLabel: { ...type.body, color: colors.text },
  linkUrl: { ...type.caption, color: colors.textFaint },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  question: { ...type.bodyStrong, color: colors.text, marginTop: space.sm },
  stance: { ...type.callout, color: colors.textDim, marginTop: space.xs },
  meta: { ...type.caption, color: colors.textFaint, marginTop: space.xs },
});
