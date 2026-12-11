import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { RowLink } from '../../src/components/kit';
import { shared } from '../../src/components/styles';

export default function MoreScreen() {
  const router = useRouter();
  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.scroll}>
      <Text style={shared.heading}>More</Text>
      <Text style={shared.subheading}>Account, billing, and community — from the BeraHost API.</Text>

      <View style={{ marginTop: 20 }}>
        <RowLink
          title="API Keys"
          subtitle="List, create (write scope) and revoke keys"
          onPress={() => router.push('/more/api-keys')}
        />
        <RowLink
          title="Support"
          subtitle="Tickets and replies"
          onPress={() => router.push('/more/support')}
        />
        <RowLink
          title="Teams"
          subtitle="Create, join, and manage teams"
          onPress={() => router.push('/more/teams')}
        />
        <RowLink
          title="Referrals"
          subtitle="Your code, progress, and rewards"
          onPress={() => router.push('/more/referrals')}
        />
        <RowLink
          title="Payments"
          subtitle="Payment history and PayHero subscribe"
          onPress={() => router.push('/more/payments')}
        />
        <RowLink
          title="Redeem a code"
          subtitle="Apply a plan code to your account"
          onPress={() => router.push('/more/redeem')}
        />
        <RowLink
          title="GitHub"
          subtitle="Connect with a token, repositories, disconnect"
          onPress={() => router.push('/more/github')}
        />
        <RowLink
          title="Leaderboard"
          subtitle="Top deployers by bot health score"
          onPress={() => router.push('/more/leaderboard')}
        />
        <RowLink
          title="Submit a bot"
          subtitle="Propose a bot for the marketplace"
          onPress={() => router.push('/more/submit-bot')}
        />
        <RowLink
          title="Settings"
          subtitle="Profile, password and photo changes"
          onPress={() => router.push('/more/settings')}
        />
      </View>
    </ScrollView>
  );
}
