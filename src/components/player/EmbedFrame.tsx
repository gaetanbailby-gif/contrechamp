import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { colors } from '@/theme/tokens';

import { openInApp } from './external';

export interface EmbedFrameProps {
  uri: string;
  width: number;
  height: number;
  title: string;
}

function isEmbedUrl(url: string): boolean {
  return (
    url === 'about:blank' ||
    /^https:\/\/(www\.)?instagram\.com\/.*\/embed/i.test(url) ||
    /^https:\/\/(www\.|web\.|m\.)?facebook\.com\/plugins\//i.test(url)
  );
}

/**
 * Natif : intégration Instagram / Facebook interactive (gestes actifs dans
 * le cadre). Les liens cliqués dans l'intégration s'ouvrent dans l'app
 * correspondante ou le navigateur.
 */
export function EmbedFrame({ uri, width, height, title }: EmbedFrameProps) {
  const [loading, setLoading] = useState(true);

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    if (!req.isTopFrame || isEmbedUrl(req.url)) return true;
    if (req.navigationType === 'click') {
      void openInApp(req.url);
      return false;
    }
    return true;
  }, []);

  return (
    <View style={{ width, height }} accessibilityLabel={title}>
      <WebView
        source={{ uri }}
        originWhitelist={['https://*', 'about:*']}
        onShouldStartLoadWithRequest={onShouldStart}
        onLoadEnd={() => setLoading(false)}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        allowsLinkPreview={false}
        bounces={false}
        setSupportMultipleWindows={false}
        style={styles.webView}
        containerStyle={styles.webView}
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
  webView: { flex: 1, backgroundColor: colors.surface },
  loader: { alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
});
