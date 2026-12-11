import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Field, NoteCard } from '../../src/components/kit';
import { shared } from '../../src/components/styles';
import { ApiError } from '../../src/lib/api';
import { validateDisplayName, validatePassword } from '../../src/lib/authValidation';
import { useSession } from '../../src/state/session';

/**
 * Settings — profile name/phone and password changes work in the app
 * since v1.1.2 (PUT /auth/profile and POST /auth/change-password accept
 * an API key with write scope). The profile photo stays website-only:
 * POST /auth/upload-avatar is session-only and the app has no image
 * picker. Register / log in are on the login screens now.
 */
export default function SettingsScreen() {
  const { hostUrl, client, user } = useSession();
  const [name, setName] = useState(user?.displayName ?? '');
  const [phone, setPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveProfile() {
    const local = validateDisplayName(name);
    if (local) {
      setError(local);
      return;
    }
    setBusy('profile');
    setError(null);
    setNote(null);
    try {
      const r = await client.updateProfile({
        displayName: name.trim() || null,
        phone: phone.trim() || undefined,
      });
      setNote(r.message);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the profile.');
    } finally {
      setBusy(null);
    }
  }

  async function changePw() {
    const local = validatePassword(newPassword);
    if (local) {
      setError(local);
      return;
    }
    if (!currentPassword) {
      setError('Enter your current password.');
      return;
    }
    setBusy('password');
    setError(null);
    setNote(null);
    try {
      const r = await client.changePassword({ currentPassword, newPassword });
      setNote(r.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not change the password.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>Settings</Text>
      <Text style={shared.subheading}>
        What this app can and cannot change about your account.
      </Text>

      {user ? (
        <Text style={[shared.mutedText, { marginTop: 8 }]}>Signed in as {user.email}.</Text>
      ) : (
        <NoteCard text="You signed in with a manually pasted API key, so no account is attached here. Profile and password changes need an account — log in with email and password instead." />
      )}

      <Text style={[shared.sectionTitle]}>Profile</Text>
      <Field
        label="Display name"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setError(null);
        }}
        placeholder="Your name"
        autoCapitalize="words"
      />
      <Field
        label="Phone (WhatsApp number for password resets)"
        value={phone}
        onChangeText={(t) => {
          setPhone(t);
          setError(null);
        }}
        placeholder="e.g. 2547..."
        keyboardType="phone-pad"
      />
      <Pressable
        onPress={saveProfile}
        disabled={busy !== null || !user}
        style={[shared.primaryButton, { marginTop: 16, opacity: busy !== null || !user ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy === 'profile' ? 'Saving…' : 'Save profile'}</Text>
      </Pressable>

      <Text style={[shared.sectionTitle]}>Change password</Text>
      <Field
        label="Current password"
        value={currentPassword}
        onChangeText={(t) => {
          setCurrentPassword(t);
          setError(null);
        }}
        placeholder="Current password"
        secure
        autoCapitalize="none"
      />
      <Field
        label="New password"
        value={newPassword}
        onChangeText={(t) => {
          setNewPassword(t);
          setError(null);
        }}
        placeholder="At least 6 characters"
        secure
        autoCapitalize="none"
      />
      <Pressable
        onPress={changePw}
        disabled={busy !== null || !user}
        style={[shared.primaryButton, { marginTop: 16, opacity: busy !== null || !user ? 0.6 : 1 }]}
      >
        <Text style={shared.primaryButtonText}>{busy === 'password' ? 'Changing…' : 'Change password'}</Text>
      </Pressable>

      {note ? <NoteCard text={note} /> : null}
      {error ? (
        <View style={{ marginTop: 16 }}>
          <Text style={shared.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={[shared.card, { marginTop: 16 }]}>
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>
          Available only on the website
        </Text>
        <Text style={[shared.mutedText, { marginTop: 8 }]}>
          • Change profile photo{'\n'}• Admin pages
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
