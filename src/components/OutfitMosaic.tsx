import React from 'react';
import { Image, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Colors } from '../theme';

const GAP = 3;

// A post or story made from an outfit with a "wearing this look" photo stores that photo first,
// marked with #look, followed by the photos of every piece.
const LOOK_MARK = '#look';
export const markLook = (url: string) => (url.endsWith(LOOK_MARK) ? url : `${url}${LOOK_MARK}`);
export const isLook = (url?: string | null) => !!url && url.endsWith(LOOK_MARK);

type Props = {
  urls: string[];
  /** Fills its parent unless a size is given. */
  style?: ViewStyle;
  /** Smaller "+N" label, for grid thumbnails. */
  compact?: boolean;
};

/** All the pieces of an outfit in one picture: used in the Feed and on profile grids. */
export default function OutfitMosaic({ urls, style, compact }: Props) {
  const tile = (url: string, key: string, more = 0) => (
    <View key={key} style={styles.tile}>
      <Image source={{ uri: url }} style={styles.image} resizeMode="contain" />
      {more > 0 && (
        <View style={styles.more}>
          <Text style={[styles.moreText, compact && styles.moreTextCompact]}>+{more}</Text>
        </View>
      )}
    </View>
  );

  let body: React.ReactNode;
  if (isLook(urls[0]) && urls.length > 1) {
    // You wearing the look, big on the left; the pieces stacked on the right.
    const pieces = urls.slice(1);
    const shown = pieces.slice(0, 4);
    const extra = pieces.length - shown.length;
    body = (
      <View style={styles.row}>
        <View style={[styles.tile, { flex: 1.7 }]}>
          <Image source={{ uri: urls[0] }} style={styles.image} resizeMode="cover" />
        </View>
        <View style={styles.column}>
          {shown.map((u, i) => tile(u, `p${i}`, i === shown.length - 1 ? extra : 0))}
        </View>
      </View>
    );
  } else if (urls.length <= 2) {
    body = <View style={styles.row}>{urls.map((u, i) => tile(u, `m${i}`))}</View>;
  } else if (urls.length === 3) {
    body = (
      <View style={styles.row}>
        {tile(urls[0], 'm0')}
        <View style={styles.column}>
          {tile(urls[1], 'm1')}
          {tile(urls[2], 'm2')}
        </View>
      </View>
    );
  } else {
    // 4 pieces: 2 x 2. 5 or more: 3 x 2, with "+N" on the last tile when there are more.
    const columns = urls.length === 4 ? 2 : 3;
    const shown = urls.slice(0, columns * 2);
    const extra = urls.length - shown.length;
    body = (
      <View style={styles.column}>
        {[0, 1].map((r) => (
          <View key={r} style={styles.row}>
            {shown.slice(r * columns, r * columns + columns).map((u, i) => {
              const index = r * columns + i;
              return tile(u, `m${index}`, index === shown.length - 1 ? extra : 0);
            })}
          </View>
        ))}
      </View>
    );
  }

  return <View style={[styles.wrap, style]}>{body}</View>;
}

const styles = StyleSheet.create({
  wrap: { width: '100%', height: '100%', backgroundColor: '#FFFDF9' },
  row: { flex: 1, flexDirection: 'row', gap: GAP },
  column: { flex: 1, gap: GAP },
  tile: { flex: 1, backgroundColor: Colors.white, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  more: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,26,26,0.45)' },
  moreText: { color: Colors.white, fontSize: 26, fontWeight: '800' },
  moreTextCompact: { fontSize: 15 },
});
