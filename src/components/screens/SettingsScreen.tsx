import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';

import { Button, Caption, Card, ConfirmSheet, Divider, Screen, SectionTitle, Segmented, SettingRow, Toggle } from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import type { TopicOrder } from '@/neutrality';
import { useRatings } from '@/state/RatingsProvider';
import { useSettings } from '@/state/SettingsProvider';
import { useUserClips } from '@/state/UserClipsProvider';
import { colors, space, type } from '@/theme/tokens';

import { isHttpsUrl, plural } from './helpers';
import { TextField } from './TextField';

export const ORDER_OPTIONS: readonly { value: TopicOrder; label: string; explanation: string }[] = [
  { value: 'recent', label: 'Récents', explanation: 'Récents : les questions mises à jour le plus récemment d’abord' },
  { value: 'theme', label: 'Par thème', explanation: 'Par thème : groupées par thème, ordre alphabétique' },
  {
    value: 'shuffle',
    label: 'Aléatoire',
    explanation: 'Aléatoire équitable : ordre tiré au sort chaque jour, identique toute la journée',
  },
];

const SOURCE_LABELS = {
  remote: 'données à jour chargées depuis le serveur',
  cache: 'copie enregistrée sur ce téléphone (serveur injoignable)',
  demo: 'données de démonstration intégrées',
} as const;

type Confirm = null | 'ratings' | 'clips';

/** Réglages (modale). */
export function SettingsScreen() {
  const { settings, update } = useSettings();
  const { status, source, error, reload } = useContent();
  const { ratings, clearAll: clearRatings } = useRatings();
  const { userClips, clearAll: clearClips } = useUserClips();
  const [urlDraft, setUrlDraft] = useState(settings.contentUrl ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reloading, setReloading] = useState(false);
  const isWeb = Platform.OS === 'web';
  const version = Constants.expoConfig?.version ?? '—';

  const saveUrl = () => {
    const v = urlDraft.trim();
    if (v === '') {
      setUrlError(null);
      update({ contentUrl: null });
      return;
    }
    if (!isHttpsUrl(v)) {
      setUrlError('Adresse invalide : elle doit commencer par https://');
      return;
    }
    setUrlError(null);
    update({ contentUrl: v });
  };

  const onReload = async () => {
    setReloading(true);
    try {
      await reload();
    } finally {
      setReloading(false);
    }
  };

  const urlChanged = urlDraft.trim() !== (settings.contentUrl ?? '');

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={64}>
      <Screen edges={['bottom']}>
        <SectionTitle style={styles.section}>Ordre du fil</SectionTitle>
        <Segmented<TopicOrder>
          accessibilityLabel="Ordre du fil"
          options={ORDER_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={settings.topicOrder}
          onChange={(v) => update({ topicOrder: v })}
        />
        <View style={styles.explanations}>
          {ORDER_OPTIONS.map((o) => (
            <Text key={o.value} style={[styles.explanation, o.value === settings.topicOrder && styles.explanationSelected]}>
              {o.explanation}
            </Text>
          ))}
        </View>
        <Caption style={styles.note}>
          Aucun ordre ne dépend de vos avis ni de l’audience. Le candidat montré en premier tourne d’une question à l’autre.
        </Caption>

        <SectionTitle style={styles.section}>Lecture</SectionTitle>
        <Card flush>
          <SettingRow
            label="Afficher les candidats sans extrait"
            description="En fin de question, une carte neutre « Aucune intervention trouvée » nomme, par ordre alphabétique, les candidats sans extrait."
            right={
              <Toggle
                value={settings.showEmptyPositions}
                onValueChange={(v) => update({ showEmptyPositions: v })}
                accessibilityLabel="Afficher les candidats sans extrait"
              />
            }
          />
          <Divider />
          <SettingRow
            label="Lecture automatique"
            right={<Toggle value={settings.autoplay} onValueChange={(v) => update({ autoplay: v })} accessibilityLabel="Lecture automatique" />}
          />
          <Divider />
          <SettingRow
            label="Démarrer son coupé"
            description={isWeb ? 'Toujours activé sur le web : les navigateurs exigent le son coupé pour la lecture automatique.' : undefined}
            right={
              <Toggle
                value={settings.startMuted}
                disabled={isWeb}
                onValueChange={(v) => update({ startMuted: v })}
                accessibilityLabel="Démarrer son coupé"
              />
            }
          />
          <Divider />
          <SettingRow
            label="Avance automatique"
            description="À la fin d’un extrait, passer au candidat suivant."
            right={<Toggle value={settings.autoAdvance} onValueChange={(v) => update({ autoAdvance: v })} accessibilityLabel="Avance automatique" />}
          />
        </Card>

        <SectionTitle style={styles.section}>Données</SectionTitle>
        <Card style={styles.dataCard}>
          <TextField
            label="Adresse des données (facultatif)"
            value={urlDraft}
            onChangeText={(t) => {
              setUrlDraft(t);
              if (urlError) setUrlError(null);
            }}
            onSubmitEditing={saveUrl}
            placeholder="https://exemple.org/content.json"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            error={urlError}
            hint="Laisser vide pour utiliser l’adresse par défaut."
          />
          <View style={styles.row}>
            <Button label="Enregistrer l’adresse" size="sm" variant="secondary" disabled={!urlChanged} onPress={saveUrl} />
            <Button
              label="Recharger"
              icon="refresh"
              size="sm"
              variant="secondary"
              loading={reloading || status === 'loading'}
              onPress={() => void onReload()}
            />
          </View>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {status === 'loading'
              ? 'État : chargement…'
              : status === 'error'
                ? 'État : aucun contenu disponible.'
                : `État : ${SOURCE_LABELS[source]}.`}
          </Text>
          {error ? <Text style={styles.statusDim}>{`Détail : ${error}`}</Text> : null}
        </Card>
        <Card flush style={styles.spaced}>
          <SettingRow
            label="Utiliser les données de démonstration"
            description="Candidats fictifs, pour essayer l’app hors connexion."
            right={
              <Toggle
                value={settings.dataMode === 'demo'}
                onValueChange={(v) => update({ dataMode: v ? 'demo' : 'auto' })}
                accessibilityLabel="Utiliser les données de démonstration"
              />
            }
          />
        </Card>

        <SectionTitle style={styles.section}>Aide</SectionTitle>
        <Card flush>
          <SettingRow
            label="Revoir le tutoriel"
            icon="help-circle-outline"
            onPress={() => {
              update({ onboardingDone: false });
              router.navigate('/');
            }}
          />
          <Divider />
          <SettingRow label="Ajouter une vidéo" icon="add-circle-outline" onPress={() => router.push('/ajouter')} />
        </Card>

        <SectionTitle style={styles.section}>Données personnelles</SectionTitle>
        <Card flush>
          <SettingRow
            label="Effacer mes avis"
            description={plural(ratings.length, 'avis', 'avis') + ' enregistré' + (ratings.length > 1 ? 's' : '')}
            icon="trash-outline"
            disabled={ratings.length === 0}
            onPress={() => setConfirm('ratings')}
          />
          <Divider />
          <SettingRow
            label="Effacer mes ajouts personnels"
            description={plural(userClips.length, 'vidéo ajoutée', 'vidéos ajoutées')}
            icon="trash-outline"
            disabled={userClips.length === 0}
            onPress={() => setConfirm('clips')}
          />
        </Card>
        <Caption style={styles.note}>Avis, réglages et ajouts restent sur ce téléphone. Aucun compte, aucune télémétrie.</Caption>

        <SectionTitle style={styles.section}>À propos</SectionTitle>
        <Card style={styles.about}>
          <Text style={styles.aboutTitle}>Contrechamp</Text>
          <Text style={styles.aboutText}>{`Version ${version}`}</Text>
          <Text style={styles.aboutText}>
            Chaque idée, tous les points de vue. Une question, puis la réponse de chaque candidat, sans algorithme de recommandation et avec le même traitement pour tous.
          </Text>
          <Text style={styles.aboutText}>Code source et pipeline : voir le README.</Text>
          <Button label="Nos engagements" variant="ghost" size="sm" onPress={() => router.navigate('/transparence')} />
        </Card>

        <ConfirmSheet
          visible={confirm !== null}
          title={confirm === 'clips' ? 'Effacer vos ajouts personnels ?' : 'Effacer tous vos avis ?'}
          message={
            confirm === 'clips'
              ? 'Toutes les vidéos ajoutées à la main sur ce téléphone seront supprimées. Cette action est définitive.'
              : 'Tous les avis enregistrés sur ce téléphone, y compris ceux du test à l’aveugle, seront supprimés. Cette action est définitive.'
          }
          confirmLabel="Effacer"
          onConfirm={() => {
            if (confirm === 'clips') clearClips();
            else clearRatings();
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  section: { marginTop: space.xl, marginBottom: space.sm },
  explanations: { gap: space.xs, marginTop: space.md },
  explanation: { ...type.callout, color: colors.textFaint },
  explanationSelected: { color: colors.text },
  note: { marginTop: space.sm },
  dataCard: { gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  status: { ...type.callout, color: colors.text },
  statusDim: { ...type.caption, color: colors.textDim },
  spaced: { marginTop: space.sm },
  about: { gap: space.sm },
  aboutTitle: { ...type.headline, color: colors.text },
  aboutText: { ...type.callout, color: colors.textDim },
});
