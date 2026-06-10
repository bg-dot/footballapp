import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { AuthProvider } from '../lib/auth'
import { colors } from '../constants/theme'

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="feed" options={{ title: 'Activity' }} />
        <Stack.Screen name="game" options={{ title: 'Beat the Model' }} />
        <Stack.Screen name="tickets" options={{ title: 'My tickets' }} />
        <Stack.Screen name="daily" options={{ title: 'Daily score' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="login" options={{ title: 'Sign in' }} />
        <Stack.Screen name="signup" options={{ title: 'Create account' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="match/[id]" options={{ title: 'Match' }} />
        <Stack.Screen name="league/[slug]" options={{ title: 'League' }} />
        <Stack.Screen name="member/[username]/index" options={{ title: 'Profile' }} />
        <Stack.Screen name="member/[username]/followers" options={{ title: 'Followers' }} />
        <Stack.Screen name="member/[username]/following" options={{ title: 'Following' }} />
        <Stack.Screen name="lists/index" options={{ title: 'Lists' }} />
        <Stack.Screen name="lists/create" options={{ title: 'New list' }} />
        <Stack.Screen name="lists/[id]" options={{ title: 'List' }} />
      </Stack>
    </AuthProvider>
  )
}
