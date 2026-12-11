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

  useEffect(() => {
    if (!ready) return;
    const onSetup = segments[0] === 'setup';
    if (!apiKey && !onSetup) router.replace('/setup');
    if (apiKey && onSetup) router.replace('/(tabs)');
  }, [ready, apiKey, segments, router]);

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
          <Stack.Screen name="setup" options={{ headerShown: false }} />
          <Stack.Screen name="deploy-new" options={{ title: 'Deploy new' }} />
          <Stack.Screen name="deployment/[kind]/[id]" options={{ title: 'Deployment' }} />
        </Stack>
      </Gate>
    </SessionProvider>
  );
}
