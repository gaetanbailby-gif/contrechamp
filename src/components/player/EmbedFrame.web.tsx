import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

import type { EmbedFrameProps } from './EmbedFrame';

/** Web : intégration Instagram / Facebook interactive dans une iframe. */
export function EmbedFrame({ uri, width, height, title }: EmbedFrameProps) {
  const [loading, setLoading] = useState(true);
  return (
    <View style={{ width, height, backgroundColor: colors.surface }}>
      <iframe
        src={uri}
        title={title}
        width={width}
        height={height}
        onLoad={() => setLoading(false)}
        allow="autoplay; encrypted-media; picture-in-picture; clipboard-write; fullscreen"
        allowFullScreen
        style={{ border: 0, width, height, display: 'block', background: colors.surface }}
      />
      {loading && (
        <View style={[StyleSheet.absoluteFill, styles.loader]}>
          <ActivityIndicator color={colors.textDim} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
});
