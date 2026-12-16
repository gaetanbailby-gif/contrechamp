import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ClipPlayer } from '@/components/player';
import {
  Badge,
  Button,
  Caption,
  Card,
  Chip,
  ConfirmSheet,
  Divider,
  IconButton,
  Screen,
  SCREEN_MAX_WIDTH,
  SectionTitle,
  Segmented,
} from '@/components/ui';
import { useContent } from '@/data/ContentProvider';
import { USER_TOPIC_PREFIX, userTopicId } from '@/data/merge';
import { formatDateFr, formatDuration } from '@/lib/format';
import { parseVideoUrl, platformLabel, type ParsedVideo } from '@/lib/platforms';
import { dailySeed } from '@/neutrality';
import { useUserClips } from '@/state/UserClipsProvider';
import { colors, radius, space, type } from '@/theme/tokens';
import type { AspectRatio, Clip, UserClip } from '@/types/content';

import { byLabel } from './helpers';
import { MIN_CLIP_SEC, validateTimeRange } from './logic';
import { PickerSheet, SelectField } from './PickerSheet';
import { TextField } from './TextField';

export const EXAMPLE_YOUTUBE_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
export const MIN_SUMMARY_CHARS = 20;
/** Délai sans frappe avant d'appliquer début/fin à l'aperçu (évite de recharger le lecteur à chaque touche). */
export const PREVIEW_TIMES_DEBOUNCE_MS = 600;
const MIN_STANCE_CHARS = 10;

type TopicMode = 'existing' | 'new';

/** Format attendu par l'aperçu / l'enregistrement. */
function previewAspect(p: ParsedVideo): AspectRatio {
  if (p.aspect) return p.aspect;
  return p.platform === 'tiktok' || p.platform === 'instagram' ? '9:16' : '16:9';
}

/** Ajouter une vidéo à la main (modale). */
export function AddClipScreen() {
  const { content } = useContent();
  const { userClips, add, remove } = useUserClips();
  const { width: winW } = useWindowDimensions();

  const [url, setUrl] = useState('');
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [topicMode, setTopicMode] = useState<TopicMode>('existing');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [newQuestion, setNewQuestion] = useState('');
  const [newThemeId, setNewThemeId] = useState<string | null>(null);
  const [startText, setStartText] = useState('');
  const [endText, setEndText] = useState('');
  // Bornes appliquées à l'aperçu : validées après une pause de frappe ou à la sortie du champ.
  const [previewTimes, setPreviewTimes] = useState({ start: '', end: '' });
  const [summary, setSummary] = useState('');
  const [stance, setStance] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [publishedAt, setPublishedAt] = useState(() => dailySeed());
  const [submitted, setSubmitted] = useState(false);
  const [picker, setPicker] = useState<null | 'topic' | 'theme'>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [saved, setSaved] = useState<{ topicId: string; candidateId: string } | null>(null);
  const [toDelete, setToDelete] = useState<UserClip | null>(null);

  const parsed = url.trim() === '' ? null : parseVideoUrl(url);
  const hasTimes = parsed?.platform === 'youtube' || parsed?.platform === 'video';
  const times = hasTimes ? validateTimeRange(startText, endText) : {};
  const committedTimes = hasTimes ? validateTimeRange(previewTimes.start, previewTimes.end) : {};

  useEffect(() => {
    if (startText === previewTimes.start && endText === previewTimes.end) return;
    const timer = setTimeout(() => setPreviewTimes({ start: startText, end: endText }), PREVIEW_TIMES_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [startText, endText, previewTimes]);
  const commitPreviewTimes = () => setPreviewTimes({ start: startText, end: endText });
  const needsId = parsed && (parsed.platform === 'youtube' || parsed.platform === 'tiktok' || parsed.platform === 'instagram');

  const candidates = useMemo(() => byLabel(content.candidates, (c) => c.name), [content.candidates]);
  const themes = useMemo(() => byLabel(content.themes, (t) => t.label), [content.themes]);
  const themeLabel = useMemo(() => new Map(content.themes.map((t) => [t.id, t.label])), [content.themes]);
  const topicItems = useMemo(
    () =>
      byLabel(content.topics, (t) => t.question).map((t) => ({
        id: t.id,
        label: t.question,
        description: themeLabel.get(t.themeId),
      })),
    [content.topics, themeLabel],
  );
  const selectedTopic = topicId ? content.topics.find((t) => t.id === topicId) : undefined;

  const candidateHasPosition =
    topicMode === 'existing' && !!selectedTopic && !!candidateId && selectedTopic.positions.some((p) => p.candidateId === candidateId);
  const needsStance = topicMode === 'new' || (!!selectedTopic && !!candidateId && !candidateHasPosition);

  // --- Validation --------------------------------------------------------------
  const errors: Record<string, string | undefined> = {};
  if (!parsed) errors.url = url.trim() === '' ? 'Collez l’adresse d’une vidéo.' : 'Adresse non reconnue.';
  else if (needsId && !parsed.videoId)
    errors.url = 'Lien court non pris en charge : ouvrez la vidéo et copiez son adresse complète.';
  if (!candidateId) errors.candidate = 'Choisissez un candidat.';
  if (topicMode === 'existing' && !selectedTopic) errors.topic = 'Choisissez une question.';
  if (topicMode === 'new') {
    if (newQuestion.trim().length < 8) errors.newQuestion = 'Formulez la question (8 caractères minimum).';
    if (!newThemeId) errors.newTheme = 'Choisissez un thème.';
  }
  if (times.startError) errors.start = times.startError;
  if (times.endError) errors.end = times.endError;
  if (summary.trim().length < MIN_SUMMARY_CHARS) errors.summary = `Résumé obligatoire (${MIN_SUMMARY_CHARS} caractères minimum).`;
  if (needsStance && stance.trim().length < MIN_STANCE_CHARS) errors.stance = 'Résumez la position en une phrase.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt.trim())) errors.publishedAt = 'Format attendu : AAAA-MM-JJ.';
  const valid = Object.values(errors).every((e) => !e);
  const shown = (key: string) => (submitted ? errors[key] : undefined);

  // --- Aperçu -----------------------------------------------------------------
  const contentW = Math.min(winW, SCREEN_MAX_WIDTH) - space.lg * 2;
  const aspect = parsed ? previewAspect(parsed) : '16:9';
  const boxW = aspect === '9:16' ? Math.min(contentW, 240) : contentW;
  const boxH = aspect === '9:16' ? Math.round((boxW * 16) / 9) : Math.round((boxW * 9) / 16);
  const previewClip: Clip | null =
    parsed && !(needsId && !parsed.videoId)
      ? {
          id: 'preview',
          platform: parsed.platform,
          url: parsed.url,
          videoId: parsed.videoId,
          mediaUrl: parsed.platform === 'video' ? parsed.url : undefined,
          start: committedTimes.start ?? (hasTimes ? undefined : parsed.start),
          end: committedTimes.endError ? undefined : committedTimes.end,
          aspect,
          sourceTitle: 'Aperçu',
          sourceName: sourceName.trim() || platformLabel(parsed.platform),
          sourceType: 'other',
          publishedAt,
          summary: summary.trim() || 'Aperçu',
          verified: false,
        }
      : null;

  const onUrlChange = (text: string) => {
    setUrl(text);
    setSaved(null);
    setPaused(false);
    const p = text.trim() === '' ? null : parseVideoUrl(text);
    if (p?.start && startText.trim() === '') {
      const start = formatDuration(p.start);
      setStartText(start);
      // Appliqué tout de suite : le lecteur de l'aperçu n'est monté qu'une fois.
      setPreviewTimes({ start, end: endText });
    }
  };

  const resetForm = () => {
    setUrl('');
    setStartText('');
    setEndText('');
    setPreviewTimes({ start: '', end: '' });
    setSummary('');
    setStance('');
    setSourceName('');
    setSourceTitle('');
    setNewQuestion('');
    setSubmitted(false);
  };

  const onSave = () => {
    setSubmitted(true);
    if (!valid || !parsed || !candidateId) return;
    const name = sourceName.trim() || platformLabel(parsed.platform);
    const clip: Clip = {
      id: 'user-pending',
      platform: parsed.platform,
      url: parsed.url,
      sourceTitle: sourceTitle.trim() || `${name} (ajout personnel)`,
      sourceName: name,
      sourceType: 'other',
      publishedAt: publishedAt.trim(),
      summary: summary.trim(),
      verified: false,
      aspect,
    };
    if (parsed.videoId) clip.videoId = parsed.videoId;
    if (parsed.platform === 'video') clip.mediaUrl = parsed.url;
    if (hasTimes) {
      if (times.start !== undefined) clip.start = times.start;
      if (times.end !== undefined) {
        clip.end = times.end;
        clip.durationSec = times.end - (times.start ?? 0);
      }
    } else if (parsed.start !== undefined) {
      clip.start = parsed.start;
    }
    const input: Omit<UserClip, 'id' | 'createdAt'> = { candidateId, clip };
    let target: string;
    if (topicMode === 'existing' && selectedTopic) {
      input.topicId = selectedTopic.id;
      target = selectedTopic.id;
      // Question créée par un ajout personnel : on garde de quoi la recréer, pour
      // que cet extrait survive à la suppression de l'ajout qui l'a créée.
      if (selectedTopic.id.startsWith(USER_TOPIC_PREFIX)) {
        input.newTopic = { question: selectedTopic.question, themeId: selectedTopic.themeId };
      }
    } else {
      input.newTopic = { question: newQuestion.trim(), themeId: newThemeId as string };
      target = userTopicId(newQuestion);
    }
    if (needsStance && stance.trim()) input.stance = stance.trim();
    add(input);
    setSaved({ topicId: target, candidateId });
    resetForm();
    AccessibilityInfo.announceForAccessibility?.('Ajout enregistré sur ce téléphone.');
  };

  const describeUserClip = (u: UserClip) => {
    const cand = content.candidates.find((c) => c.id === u.candidateId);
    const question = u.topicId
      ? content.topics.find((t) => t.id === u.topicId)?.question
      : u.newTopic
        ? u.newTopic.question
        : undefined;
    return { name: cand?.name ?? 'Candidat inconnu', question: question ?? 'Question introuvable' };
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={64}>
      <Screen edges={['bottom']}>
        <Card style={styles.note}>
          <Text style={styles.noteText}>
            Vos ajouts restent sur ce téléphone et apparaissent avec le badge « Ajout personnel ».
          </Text>
        </Card>


        <SectionTitle style={styles.section}>Vidéo</SectionTitle>
        <TextField
          label="Adresse de la vidéo"
          value={url}
          onChangeText={onUrlChange}
          placeholder="https://www.youtube.com/watch?v=…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          error={url.trim() !== '' ? errors.url : shown('url')}
          hint="YouTube, TikTok, Instagram, Facebook ou fichier vidéo (.mp4, .m3u8…)."
        />
        <View style={styles.detectRow}>
          {parsed && !errors.url ? (
            <Text style={styles.detected} accessibilityLiveRegion="polite">
              {`Détecté : ${platformLabel(parsed.platform)}${parsed.videoId ? ` · identifiant ${parsed.videoId}` : ''}`}
            </Text>
          ) : (
            <View style={styles.flex} />
          )}
          <Button label="Exemple YouTube" size="sm" variant="ghost" onPress={() => onUrlChange(EXAMPLE_YOUTUBE_URL)} />
        </View>
        {url === EXAMPLE_YOUTUBE_URL ? (
          <Caption>Exemple : « Big Buck Bunny », film libre de la Blender Foundation, pour tester le lecteur uniquement.</Caption>
        ) : null}

        {previewClip ? (
          <View style={[styles.preview, { width: boxW, height: boxH }]}>
            <ClipPlayer
              key={`${previewClip.url}|${previewClip.start ?? ''}|${previewClip.end ?? ''}`}
              clip={previewClip}
              active
              paused={paused}
              muted={muted}
              width={boxW}
              height={boxH}
              onTogglePause={() => setPaused((p) => !p)}
              onToggleMute={() => setMuted((m) => !m)}
              onEnded={() => setPaused(true)}
            />
          </View>
        ) : null}

        {hasTimes ? (
          <View style={styles.timesRow}>
            <TextField
              style={styles.flex}
              label="Début (mm:ss)"
              value={startText}
              onChangeText={setStartText}
              onBlur={commitPreviewTimes}
              placeholder="0:00"
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              error={startText.trim() !== '' ? errors.start : undefined}
            />
            <TextField
              style={styles.flex}
              label="Fin (mm:ss)"
              value={endText}
              onChangeText={setEndText}
              onBlur={commitPreviewTimes}
              placeholder="1:30"
              keyboardType="numbers-and-punctuation"
              autoCorrect={false}
              error={endText.trim() !== '' ? errors.end : undefined}
            />
          </View>
        ) : null}
        {hasTimes ? <Caption style={styles.hint}>{`Facultatif. Durée de l’extrait : ${MIN_CLIP_SEC} s à 10 min.`}</Caption> : null}

        <SectionTitle style={styles.section}>Candidat</SectionTitle>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Candidat">
          {candidates.map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              selected={candidateId === c.id}
              onPress={() => setCandidateId(c.id)}
              accessibilityLabel={`${c.name}, ${c.party}`}
            />
          ))}
        </View>
        {shown('candidate') ? <Text style={styles.error}>{shown('candidate')}</Text> : null}

        <SectionTitle style={styles.section}>Question</SectionTitle>
        <Segmented<TopicMode>
          accessibilityLabel="Type de question"
          options={[
            { value: 'existing', label: 'Question existante' },
            { value: 'new', label: 'Nouvelle question' },
          ]}
          value={topicMode}
          onChange={setTopicMode}
        />
        <View style={styles.block}>
          {topicMode === 'existing' ? (
            <SelectField
              label="Question"
              value={selectedTopic?.question ?? null}
              placeholder="Choisir une question"
              onPress={() => setPicker('topic')}
              error={shown('topic')}
            />
          ) : (
            <>
              <TextField
                label="Nouvelle question"
                value={newQuestion}
                onChangeText={setNewQuestion}
                placeholder="Ex. Faut-il instaurer… ?"
                hint="Formulation neutre et ouverte, sans nom de candidat."
                error={shown('newQuestion')}
              />
              <SelectField
                label="Thème"
                value={newThemeId ? (themeLabel.get(newThemeId) ?? null) : null}
                placeholder="Choisir un thème"
                onPress={() => setPicker('theme')}
                error={shown('newTheme')}
              />
            </>
          )}
          {candidateHasPosition ? (
            <Caption>Ce candidat a déjà une position sur cette question : l’extrait y sera ajouté.</Caption>
          ) : null}
          {needsStance ? (
            <TextField
              label="Position du candidat, en une phrase"
              value={stance}
              onChangeText={setStance}
              placeholder="Ex. Propose de…"
              hint="Sans nom propre : cette phrase sert aussi au test à l’aveugle."
              error={shown('stance')}
            />
          ) : null}
        </View>

        <SectionTitle style={styles.section}>Résumé et source</SectionTitle>
        <View style={styles.block}>
          <TextField
            label="Résumé de l’extrait"
            value={summary}
            onChangeText={setSummary}
            multiline
            placeholder="Ex. Il propose de… / Elle affirme que…"
            hint={`Factuel et attribué, sans adjectif évaluatif (${summary.trim().length} / ${MIN_SUMMARY_CHARS} caractères minimum).`}
            error={shown('summary')}
          />
          <TextField
            label="Source (média ou compte)"
            value={sourceName}
            onChangeText={setSourceName}
            placeholder={parsed ? platformLabel(parsed.platform) : 'Ex. nom de la chaîne'}
          />
          <TextField
            label="Titre de la vidéo (facultatif)"
            value={sourceTitle}
            onChangeText={setSourceTitle}
            placeholder="Titre tel que publié"
          />
          <TextField
            label="Date de publication (AAAA-MM-JJ)"
            value={publishedAt}
            onChangeText={setPublishedAt}
            autoCorrect={false}
            keyboardType="numbers-and-punctuation"
            error={shown('publishedAt')}
            hint={!errors.publishedAt ? formatDateFr(publishedAt) : undefined}
          />
        </View>

        <Button label="Enregistrer l’ajout" icon="checkmark" fullWidth onPress={onSave} style={styles.save} />
        {submitted && !valid ? <Text style={[styles.error, styles.center]}>Vérifiez les champs signalés.</Text> : null}
        {/* Confirmation affichée près du bouton (là où se trouve l'utilisateur), pas en haut du formulaire. */}
        {saved ? (
          <Card style={styles.saved}>
            <View style={styles.savedRow}>
              <Ionicons name="checkmark-circle-outline" size={20} color={colors.text} />
              <Text style={styles.savedText} accessibilityLiveRegion="polite">
                Ajout enregistré sur ce téléphone.
              </Text>
            </View>
            <Button
              label="Voir dans le fil"
              size="sm"
              variant="secondary"
              onPress={() => router.navigate({ pathname: '/', params: { topic: saved.topicId, candidate: saved.candidateId } })}
            />
          </Card>
        ) : null}

        <SectionTitle style={styles.section}>Mes ajouts</SectionTitle>
        {userClips.length === 0 ? (
          <Caption>Aucun ajout pour l’instant.</Caption>
        ) : (
          <Card flush>
            {userClips.map((u, i) => {
              const d = describeUserClip(u);
              return (
                <View key={u.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.userRow}>
                    <View style={styles.flex}>
                      <Text style={styles.userName}>{d.name}</Text>
                      <Text style={styles.userQuestion} numberOfLines={2}>
                        {d.question}
                      </Text>
                      <Text style={styles.userMeta}>
                        {`${platformLabel(u.clip.platform)} · ${u.clip.sourceName} · ${formatDateFr(u.clip.publishedAt)}`}
                      </Text>
                      <Badge label="Ajout personnel" style={styles.userBadge} />
                    </View>
                    <IconButton icon="trash-outline" accessibilityLabel={`Supprimer l’ajout : ${d.name}, ${d.question}`} onPress={() => setToDelete(u)} />
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        <PickerSheet
          visible={picker === 'topic'}
          title="Choisir une question"
          items={topicItems}
          selectedId={topicId}
          searchable
          searchPlaceholder="Rechercher une question"
          onSelect={(id) => {
            setTopicId(id);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
        <PickerSheet
          visible={picker === 'theme'}
          title="Choisir un thème"
          items={themes.map((t) => ({ id: t.id, label: t.label }))}
          selectedId={newThemeId}
          onSelect={(id) => {
            setNewThemeId(id);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
        <ConfirmSheet
          visible={toDelete !== null}
          title="Supprimer cet ajout ?"
          message="La vidéo sera retirée de votre fil sur ce téléphone."
          confirmLabel="Supprimer"
          onConfirm={() => {
            if (toDelete) remove(toDelete.id);
            setToDelete(null);
          }}
          onCancel={() => setToDelete(null)}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  note: { marginTop: space.lg },
  noteText: { ...type.callout, color: colors.textDim },
  saved: { marginTop: space.md, gap: space.sm },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  savedText: { ...type.callout, color: colors.text, flex: 1 },
  section: { marginTop: space.xl, marginBottom: space.sm },
  detectRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  detected: { ...type.caption, color: colors.text, flex: 1 },
  preview: {
    alignSelf: 'center',
    marginTop: space.md,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  timesRow: { flexDirection: 'row', gap: space.md, marginTop: space.lg },
  hint: { marginTop: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  error: { ...type.caption, color: colors.signal, marginTop: space.xs },
  block: { gap: space.md, marginTop: space.md },
  save: { marginTop: space.xl },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  userName: { ...type.bodyStrong, color: colors.text },
  userQuestion: { ...type.callout, color: colors.textDim, marginTop: space.xxs },
  userMeta: { ...type.caption, color: colors.textFaint, marginTop: space.xxs },
  userBadge: { marginTop: space.xs, alignSelf: 'flex-start' },
});
