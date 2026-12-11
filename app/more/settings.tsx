import * as Linking from 'expo-linking';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { useSession } from '../../src/state/session';

/**
 * Settings — honest limitation screen. Profile name, password, and photo
 * changes are session-only endpoints (auth.ts / settings page) with no
 * API-key equivalent, so the app states that plainly and links out.
 */
export default function SettingsScreen() {
  const { hostUrl } = useSession();
  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Settings</Text>
      <Text style={shared.subheading}>
        What this app can and cannot change about your account.
      </Text>

      <NoteCard text="Profile, password, and photo changes need the BeraHost website. Those endpoints are session-only — there is no API-key equivalent, so this app does not pretend to offer them." />

      <View style={[shared.card, { marginTop: 16 }]}>
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>
          Available only on the website
        </Text>
        <Text style={[shared.mutedText, { marginTop: 8 }]}>
          • Change profile name{'\n'}• Change password{'\n'}• Change profile photo{'\n'}•
          Register / log in (the app signs in with an API key only)
        </Text>
      </View>

      <View style={[shared.card, { marginTop: 16 }]}>
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>
          Available in this app
        </Text>
        <Text style={[shared.mutedText, { marginTop: 8 }]}>
          • Switch host (Profile tab){'\n'}• API keys (More → API Keys){'\n'}• Sign out — clears
          the stored API key (Profile tab)
        </Text>
      </View>

      <Pressable
        onPress={() => Linking.openURL(`${hostUrl}/settings`)}
        style={[shared.primaryButton, { marginTop: 20 }]}
      >
        <Text style={shared.primaryButtonText}>Open BeraHost website settings</Text>
      </Pressable>
    </ScrollView>
  );
}
