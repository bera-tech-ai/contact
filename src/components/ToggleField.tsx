import React, { useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { colors } from '../lib/theme';
import { shared } from './styles';

/**
 * One boolean env var, rendered the same everywhere: deploy form, bot
 * detail, and the bot console. A switch plus a typeable true/false box —
 * flip it, or type true/false (also accepts 1/0, on/off, yes/no).
 * Saved as env "true"/"false"; the platform accepts both that and "1"/"0"
 * when seeding, so older deployments still read correctly.
 */
export function ToggleField({
  label,
  desc,
  envLine,
  value,
  onChange,
  editable = true,
}: {
  label: string;
  desc: string;
  envLine: string;
  value: boolean;
  onChange: (v: boolean) => void;
  editable?: boolean;
}) {
  const [text, setText] = useState(value ? 'true' : 'false');
  const [invalid, setInvalid] = useState(false);

  function onText(t: string) {
    setText(t);
    const v = t.trim().toLowerCase();
    if (['true', '1', 'on', 'yes'].includes(v)) {
      setInvalid(false);
      onChange(true);
    } else if (['false', '0', 'off', 'no'].includes(v)) {
      setInvalid(false);
      onChange(false);
    } else {
      setInvalid(true);
    }
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <View style={{ flex: 1, marginRight: 12 }}>
        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{label}</Text>
        <Text style={[shared.mutedText, { marginTop: 2 }]}>{desc}</Text>
        <Text style={[shared.mutedText, { marginTop: 2 }]}>{envLine}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <Switch
          value={value}
          disabled={!editable}
          onValueChange={(v) => {
            onChange(v);
            setText(v ? 'true' : 'false');
            setInvalid(false);
          }}
          trackColor={{ false: colors.border, true: colors.red }}
        />
        {editable ? (
          <TextInput
            style={[
              shared.input,
              {
                width: 72,
                paddingVertical: 4,
                paddingHorizontal: 8,
                fontSize: 13,
                textAlign: 'center',
                borderColor: invalid ? '#FF6B6B' : colors.border,
              },
            ]}
            value={text}
            onChangeText={onText}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="true"
            placeholderTextColor={colors.faint}
          />
        ) : (
          <Text style={[shared.mutedText, { fontSize: 13 }]}>{value ? 'true' : 'false'}</Text>
        )}
        {invalid ? <Text style={[shared.errorText, { fontSize: 12 }]}>true or false</Text> : null}
      </View>
    </View>
  );
}
