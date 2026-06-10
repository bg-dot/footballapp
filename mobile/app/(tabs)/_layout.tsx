import { Tabs } from 'expo-router'
import { View, StyleSheet, ColorValue } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAuth } from '../../lib/auth'
import NotificationBell from '../../components/NotificationBell'
import Avatar from '../../components/Avatar'
import { colors } from '../../constants/theme'

type IoniconName = keyof typeof Ionicons.glyphMap

// Instagram-style: filled icon when active, outline when not
function TabIcon({
  name,
  focused,
  color,
}: {
  name: IoniconName
  focused: boolean
  color: ColorValue
}) {
  const icon = focused ? name : (`${name}-outline` as IoniconName)
  return <Ionicons name={icon} size={26} color={color as string} />
}

function ProfileTabIcon({ focused }: { focused: boolean }) {
  const { profile } = useAuth()
  return (
    <View style={[styles.avatarRing, focused && styles.avatarRingActive]}>
      <Avatar url={profile?.avatar_url} username={profile?.username} size={26} />
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 60,
        },
        tabBarItemStyle: { paddingTop: 8 },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textSub,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '90X',
          headerRight: () => <NotificationBell />,
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="home" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="matches"
        options={{
          title: 'Matches',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="football" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="leagues"
        options={{
          title: 'Leagues',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="trophy" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ focused, color }) => (
            <TabIcon name="search" focused={focused} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ focused }) => <ProfileTabIcon focused={focused} />,
        }}
      />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  avatarRing: {
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 1,
  },
  avatarRingActive: {
    borderColor: colors.text,
  },
})
