import type { AspectRatio } from '@/types/content';
import { aspectValue } from '@/lib/platforms';

export interface MediaBox {
  width: number;
  height: number;
  left: number;
  top: number;
}

/**
 * Cadre du média dans le slide :
 *  - 9:16 → « cover » (remplit le slide, débords rognés) ;
 *  - 16:9, 1:1, 4:5 → « contain » (pleine largeur, centré verticalement).
 */
export function mediaBox(aspect: AspectRatio | undefined, width: number, height: number): MediaBox {
  const a = aspectValue(aspect ?? '16:9');
  const W = Math.max(1, width);
  const H = Math.max(1, height);
  let w: number;
  let h: number;
  if (aspect === '9:16') {
    // cover
    if (W / H > a) {
      w = W;
      h = W / a;
    } else {
      h = H;
      w = H * a;
    }
  } else {
    // contain
    if (W / H > a) {
      h = H;
      w = H * a;
    } else {
      w = W;
      h = W / a;
    }
  }
  return {
    width: Math.round(w),
    height: Math.round(h),
    left: Math.round((W - w) / 2),
    top: Math.round((H - h) / 2),
  };
}

/** true si le média ne couvre pas tout le slide (afficher un fond flouté). */
export function needsBackdrop(box: MediaBox, width: number, height: number): boolean {
  return box.width < width - 1 || box.height < height - 1;
}

/**
 * Le lecteur YouTube (react-native-youtube-iframe) affiche toujours un
 * lecteur 16:9 sur toute la largeur de sa WebView. Pour afficher une vidéo
 * d'un autre format dans `box`, on dimensionne la WebView en 16:9 avec la
 * hauteur de `box` (la vidéo y est centrée, bandes noires hors du slide).
 */
export function youtubeFrame(box: MediaBox, aspect: AspectRatio | undefined): MediaBox {
  const a = aspectValue(aspect ?? '16:9');
  if (a >= 16 / 9 - 0.001) return box;
  const h = box.height;
  const w = h * (16 / 9);
  return {
    width: Math.round(w),
    height: Math.round(h),
    left: Math.round(box.left + (box.width - w) / 2),
    top: box.top,
  };
}

/** Clamp 0..1 (NaN → 0). */
export function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}
