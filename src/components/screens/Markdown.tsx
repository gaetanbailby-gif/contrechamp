import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme/tokens';

/** Découpe une ligne en segments normaux / **gras**. */
function inline(text: string, keyPrefix: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter((p) => p !== '');
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
      <Text key={`${keyPrefix}-${i}`} style={styles.bold}>
        {p.slice(2, -2)}
      </Text>
    ) : (
      <Fragment key={`${keyPrefix}-${i}`}>{p}</Fragment>
    ),
  );
}

type Block = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

export function parseMarkdownBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((l) => l.trim()).filter((l) => l !== '');
    let para: string[] = [];
    let list: string[] | null = null;
    const flushPara = () => {
      if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
      para = [];
    };
    const flushList = () => {
      if (list && list.length) blocks.push({ kind: 'ul', items: list });
      list = null;
    };
    for (const line of lines) {
      const m = /^[-*]\s+(.*)$/.exec(line);
      if (m) {
        flushPara();
        list = list ?? [];
        list.push(m[1]);
      } else {
        flushList();
        para.push(line.replace(/^#+\s*/, ''));
      }
    }
    flushPara();
    flushList();
  }
  return blocks;
}

/** Rendu Markdown minimal : paragraphes, puces « - », **gras**. */
export function Markdown({ source }: { source: string }) {
  const blocks = parseMarkdownBlocks(source);
  return (
    <View style={styles.root}>
      {blocks.map((b, i) =>
        b.kind === 'p' ? (
          <Text key={i} style={styles.p}>
            {inline(b.text, `p${i}`)}
          </Text>
        ) : (
          <View key={i} style={styles.list}>
            {b.items.map((item, j) => (
              <View key={j} style={styles.item}>
                <Text style={styles.bullet}>{'•'}</Text>
                <Text style={styles.itemText}>{inline(item, `l${i}-${j}`)}</Text>
              </View>
            ))}
          </View>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  p: { ...type.callout, color: colors.textDim },
  bold: { fontWeight: '700', color: colors.text },
  list: { gap: space.xs },
  item: { flexDirection: 'row', gap: space.sm, paddingRight: space.sm },
  bullet: { ...type.callout, color: colors.textFaint, width: 12 },
  itemText: { ...type.callout, color: colors.textDim, flex: 1 },
});
