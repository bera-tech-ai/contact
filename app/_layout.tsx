import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SessionProvider, useSession } from '../src/state/session';
import { colors } from '../src/lib/theme';

function Gate({ children }: { children: React.ReactNode }) {
  const { ready, apiKey } = useSession();
  const segments = useSegments();
  const router = useRouter();

  // Auth screens are public: login (default), register, forgot-password,
  // and setup (manual API-key entry). Everything else needs a session.
  const onAuthScreen =
    segments[0] === 'login' ||
    segments[0] === 'register' ||
    segments[0] === 'forgot-password' ||
    segments[0] === 'setup';

  useEffect(() => {
    if (!ready) return;
    if (!apiKey && !onAuthScreen) router.replace('/login');
    if (apiKey && onAuthScreen) router.replace('/(tabs)');
  }, [ready, apiKey, segments, router, onAuthScreen]);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator color={colors.red} size="large" />
      </View>
    );
  }
  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <Gate>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="register" options={{ headerShown: false }} />
          <Stack.Screen name="forgot-password" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ headerShown: false }} />
          <Stack.Screen name="deploy-new" options={{ title: 'Deploy new' }} />
          <Stack.Screen name="bots/[id]" options={{ title: 'Bot' }} />
          <Stack.Screen name="deployment/[kind]/[id]" options={{ title: 'Deployment' }} />
        </Stack>
      </Gate>
    </SessionProvider>
  );
}
