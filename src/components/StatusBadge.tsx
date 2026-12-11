import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { statusColors } from '../lib/theme';

/** Status pill. Text is the platform's own status string, upper-cased. */
export function StatusBadge({ status }: { status: string }) {
  const c = statusColors(status);
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.text, { color: c.fg }]}>{status.toUpperCase()}</Text>
      {status === 'running' ? <View style={styles.dot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  text: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#7CFC9A' },
});
