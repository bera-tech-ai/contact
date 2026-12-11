import * as Clipboard from 'expo-clipboard';
import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { shared } from './styles';
import { colors } from '../lib/theme';

/** Red-tinted error card showing the server's own message. */
export function ErrCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={[shared.card, { marginTop: 16, borderColor: colors.red }]}>
      <Text style={shared.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} style={[shared.outlineButton, { marginTop: 12 }]}>
          <Text style={shared.outlineButtonText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Plain explanatory note (honest-limits copy lives here). */
export function NoteCard({ text }: { text: string }) {
  return (
    <View style={[shared.card, { marginTop: 16 }]}>
      <Text style={shared.mutedText}>{text}</Text>
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  secure,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secure?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'url' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={shared.label}>{label}</Text>
      <TextInput
        style={[shared.input, multiline ? shared.inputMultiline : null]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.faint}
        autoCapitalize={autoCapitalize ?? 'none'}
        autoCorrect={false}
        multiline={multiline}
        secureTextEntry={secure}
        keyboardType={keyboardType ?? 'default'}
      />
    </View>
  );
}

/** Selectable text + a Copy button (expo-clipboard). Used for secrets shown once. */
export function Copyable({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  const [copied, setCopied] = React.useState(false);
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={shared.label}>{label}</Text>
      <Text
        selectable
        style={{
          color: colors.text,
          fontSize: 14,
          lineHeight: 20,
          fontFamily: mono ? 'monospace' : undefined,
          backgroundColor: colors.surface2,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 10,
          padding: 12,
        }}
      >
        {value}
      </Text>
      <Pressable
        onPress={async () => {
          await Clipboard.setStringAsync(value);
          setCopied(true);
        }}
        style={[shared.outlineButton, { alignSelf: 'flex-start', marginTop: 8 }]}
      >
        <Text style={shared.outlineButtonText}>{copied ? 'Copied' : 'Copy'}</Text>
      </Pressable>
    </View>
  );
}

/** A tappable row linking to another screen. */
export function RowLink({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[shared.card, { marginBottom: 10 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
          {subtitle ? (
            <Text style={[shared.mutedText, { marginTop: 3 }]}>{subtitle}</Text>
          ) : null}
        </View>
        <Text style={{ color: colors.faint, fontSize: 18 }}>›</Text>
      </View>
    </Pressable>
  );
}

/** Filter chip. */
export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        borderColor: active ? colors.red : colors.border,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 14,
        paddingVertical: 8,
        backgroundColor: active ? '#2A0A0B' : colors.surface,
      }}
    >
      <Text style={{ color: active ? colors.text : colors.muted, fontSize: 13, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Simple usage bar (used / max). */
export function UsageBar({
  label,
  used,
  max,
}: {
  label: string;
  used: number;
  max: number;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
        <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
          {used} / {max}
        </Text>
      </View>
      <View
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: colors.border,
          marginTop: 6,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            height: 6,
            width: `${pct}%`,
            backgroundColor: pct >= 100 ? colors.red : colors.green,
          }}
        />
      </View>
    </View>
  );
}
