import React, { forwardRef, useEffect, useRef } from 'react';
import { Image, StyleSheet, View } from 'react-native';

/** Pieces that fit in the picture; any others are left out. */
export const OUTFIT_COLLAGE_MAX = 6;

type Props = {
  images: string[];
  /** Called once every photo has loaded (or failed), so the collage can be captured. */
  onReady?: () => void;
};

/**
 * All the pieces of an outfit (clothes, shoes, bags) laid out on white, like a flat lay.
 * Shown in the try-on sheet, then captured as one picture and sent to the try-on AI,
 * which dresses the person in everything at once.
 */
const OutfitCollage = forwardRef<View, Props>(({ images, onReady }, ref) => {
  const pieces = images.slice(0, OUTFIT_COLLAGE_MAX);
  const settled = useRef(new Set<number>());

  useEffect(() => {
    settled.current = new Set();
    if (!pieces.length) onReady?.();
  }, [pieces.join('|')]);

  const markSettled = (index: number) => {
    settled.current.add(index);
    if (settled.current.size === pieces.length) onReady?.();
  };

  // One column for 1-2 pieces, two columns for more. Shoes and bags usually come last,
  // so they land at the bottom, where they are worn.
  const columns = pieces.length <= 2 ? 1 : 2;
  const rows = Math.ceil(pieces.length / columns);

  return (
    <View ref={ref} collapsable={false} style={styles.canvas}>
      {Array.from({ length: rows }).map((_, row) => (
        <View key={row} style={styles.row}>
          {pieces.slice(row * columns, row * columns + columns).map((uri, i) => {
            const index = row * columns + i;
            return (
              <View key={`${index}-${uri}`} style={styles.cell}>
                <Image
                  source={{ uri }}
                  style={styles.image}
                  resizeMode="contain"
                  onLoadEnd={() => markSettled(index)}
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
});

export default OutfitCollage;

const styles = StyleSheet.create({
  canvas: { width: '100%', height: '100%', backgroundColor: '#FFFFFF', padding: 10, gap: 10 },
  row: { flex: 1, flexDirection: 'row', gap: 10 },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
});
