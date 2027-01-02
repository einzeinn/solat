import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from 'adhan';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const NAMES = { fajr: 'Subuh', dhuhr: 'Dzuhur', asr: 'Ashar', maghrib: 'Maghrib', isha: 'Isya' };
const DAYS = 10;

function params() {
  const p = CalculationMethod.Other();
  p.fajrAngle = 20;
  p.ishaAngle = 18;
  p.madhab = Madhab.Shafi;
  p.adjustments = { fajr: 2, sunrise: -2, dhuhr: 3, asr: 2, maghrib: 3, isha: 3 };
  return p;
}

export function timesFor({ latitude, longitude }, date) {
  const t = new PrayerTimes(new Coordinates(latitude, longitude), date, params());
  return Object.keys(NAMES).map((key) => ({ key, name: NAMES[key], time: t[key] }));
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const soundFor = (key) => (key === 'fajr' ? 'adzan_subuh.wav' : 'adzan.wav');
const channelFor = (key) => (key === 'fajr' ? 'adzan-subuh' : 'adzan');

async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('adzan-subuh', {
    name: 'Adzan Subuh',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'adzan_subuh.wav',
  });
  await Notifications.setNotificationChannelAsync('adzan', {
    name: 'Adzan',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'adzan.wav',
  });
}

export async function scheduleAdzan(coords) {
  await ensureChannels();
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return { granted: false, scheduled: 0 };

  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = new Date();
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    for (const p of timesFor(coords, day)) {
      if (p.time <= now) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Waktu ${p.name}`,
          body: 'Sudah masuk waktu solat.',
          sound: soundFor(p.key),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: p.time,
          channelId: channelFor(p.key),
        },
      });
    }
  }
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return { granted: true, scheduled: scheduled.length };
}

export async function sendTestNotification() {
  await ensureChannels();
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) throw new Error('Izin notifikasi belum diberikan.');
  const date = new Date(Date.now() + 5000);
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Tes notifikasi Jadwal Solat',
      body: 'Jika pesan ini muncul, notifikasi aplikasi berhasil diterima.',
      sound: 'adzan.wav',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      channelId: 'adzan',
    },
  });
}
