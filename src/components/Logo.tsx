import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/theme';

/** Red diamond logo, drawn with plain Views — no image asset needed. */
export function Diamond({ size = 28 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        backgroundColor: colors.red,
        transform: [{ rotate: '45deg' }],
        borderRadius: size * 0.08,
      }}
    />
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <View style={styles.row}>
      <Diamond size={size} />
      <Text style={[styles.wordmark, { fontSize: size * 0.95 }]}>BeraHost</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wordmark: { color: colors.text, fontWeight: '800', letterSpacing: 0.2 },
});
