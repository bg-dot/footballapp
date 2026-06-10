// Local match reminders for watchlisted matches.
//
// Scheduled on-device (no push server needed): adding a match to your
// watchlist schedules a notification 15 minutes before kickoff; removing it
// cancels the reminder. Works in Expo Go and standalone builds.

import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'

const STORAGE_KEY = 'watchlist-reminders' // matchId -> notificationId
const REMIND_BEFORE_MS = 15 * 60 * 1000

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

let channelReady = false
async function ensureChannel() {
  if (channelReady || Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync('match-reminders', {
    name: 'Match reminders',
    importance: Notifications.AndroidImportance.HIGH,
  })
  channelReady = true
}

async function getReminderMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

async function setReminderMap(map: Record<string, string>) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map))
}

/**
 * Schedule a "kick-off soon" reminder. Returns false when the user denied
 * notification permission or the match starts too soon to remind.
 */
export async function scheduleMatchReminder(match: {
  id: string
  kickoff_at: string
  home_team?: { name: string } | null
  away_team?: { name: string } | null
}): Promise<boolean> {
  const fireAt = new Date(new Date(match.kickoff_at).getTime() - REMIND_BEFORE_MS)
  if (fireAt.getTime() <= Date.now()) return false

  const { status } = await Notifications.requestPermissionsAsync()
  if (status !== 'granted') return false

  await ensureChannel()

  const home = match.home_team?.name ?? 'Home'
  const away = match.away_team?.name ?? 'Away'
  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Kick-off in 15 minutes ⚽',
      body: `${home} vs ${away} is about to start.`,
      data: { matchId: match.id },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: fireAt,
      channelId: Platform.OS === 'android' ? 'match-reminders' : undefined,
    },
  })

  const map = await getReminderMap()
  map[match.id] = notificationId
  await setReminderMap(map)
  return true
}

export async function cancelMatchReminder(matchId: string) {
  const map = await getReminderMap()
  const notificationId = map[matchId]
  if (!notificationId) return
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId)
  } catch {
    // already fired or cancelled — nothing to do
  }
  delete map[matchId]
  await setReminderMap(map)
}
