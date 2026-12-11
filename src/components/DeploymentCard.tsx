import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { deploymentName, deploymentSubtitle, type AnyDeployment } from '../lib/api';
import { colors, radius } from '../lib/theme';
import { StatusBadge } from './StatusBadge';

export function DeploymentCard({
  deployment,
  onPress,
  footer,
}: {
  deployment: AnyDeployment;
  onPress?: () => void;
  footer?: React.ReactNode;
}) {
  const typeLabel = deployment.kind === 'bot' ? 'Bot' : 'Web';
  const platform = deployment.kind === 'bot' ? deployment.platform : null;
  return (
    <Pressable onPress={onPress} style={styles.card}>
      <View style={styles.topRow}>
        <Text style={styles.name} numberOfLines={1}>
          {deploymentName(deployment)}
        </Text>
        <StatusBadge status={deployment.status} />
      </View>
      <Text style={styles.meta} numberOfLines={1}>
        {typeLabel}
        {platform ? ` · ${platform}` : ''}
        {deployment.kind === 'web' && deployment.branch ? ` · ${deployment.branch}` : ''}
      </Text>
      {deploymentSubtitle(deployment) ? (
        <Text style={styles.sub} numberOfLines={1}>
          {deploymentSubtitle(deployment)}
        </Text>
      ) : null}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: 16,
    marginBottom: 12,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  name: { color: colors.text, fontSize: 19, fontWeight: '800', flex: 1 },
  meta: { color: colors.muted, fontSize: 13, marginTop: 8 },
  sub: { color: colors.faint, fontSize: 12, marginTop: 4 },
  footer: { flexDirection: 'row', marginTop: 14, gap: 10 },
});
