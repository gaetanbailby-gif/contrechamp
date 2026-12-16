import { resolveAspect } from '@/lib/platforms';

import { DirectVideo } from './DirectVideo';
import { PlayerPoster } from './PlayerPoster';
import { SocialEmbed } from './SocialEmbed';
import { TextClipCard } from './TextClipCard';
import { TikTokNative } from './TikTokNative';
import { OverlayInsetsContext } from './overlayInsets';
import type { ClipPlayerProps } from './types';
import { YouTubeNative } from './YouTubeNative';

/**
 * Lecteur d'extrait (natif iOS / Android). Voir docs/ARCHITECTURE.md §4.4.
 *  - active = false → poster seul : aucune WebView ni lecteur monté ;
 *  - active = true → lecteur de la plateforme, lecture sauf si paused.
 * Le lecteur est remonté (clé = id du clip) à chaque activation : il repart
 * de `start`.
 */
export function ClipPlayer(props: ClipPlayerProps) {
  return (
    <OverlayInsetsContext.Provider value={props.overlayInsets ?? null}>
      <PlayerSwitch {...props} />
    </OverlayInsetsContext.Provider>
  );
}

function PlayerSwitch(props: ClipPlayerProps) {
  const { clip, active, paused, muted, width, height } = props;

  if (clip.platform === 'text') {
    return (
      <TextClipCard
        key={`${clip.id}:${active ? 'on' : 'off'}`}
        clip={clip}
        width={width}
        height={height}
        running={active && !paused}
        paused={paused}
        onTogglePause={active ? props.onTogglePause : undefined}
        onEnded={props.onEnded}
      />
    );
  }

  if (!active) {
    return <PlayerPoster clip={clip} width={width} height={height} aspect={resolveAspect(clip)} />;
  }

  const inner = {
    clip,
    paused,
    muted,
    width,
    height,
    onTogglePause: props.onTogglePause,
    onToggleMute: props.onToggleMute,
    onEnded: props.onEnded,
    onError: props.onError,
  };

  switch (clip.platform) {
    case 'youtube':
      return <YouTubeNative key={clip.id} {...inner} />;
    case 'tiktok':
      return <TikTokNative key={clip.id} {...inner} />;
    case 'instagram':
    case 'facebook':
      return (
        <SocialEmbed
          key={clip.id}
          clip={clip}
          width={width}
          height={height}
          suspended={props.suspended ?? false}
          onInteractiveChange={props.onInteractiveChange}
        />
      );
    case 'video':
      return <DirectVideo key={clip.id} {...inner} />;
    default:
      return <PlayerPoster clip={clip} width={width} height={height} />;
  }
}
