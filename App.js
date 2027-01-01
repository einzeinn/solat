import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { scheduleAdzan, timesFor } from './prayer';
import { registerBackground } from './background';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function nextPrayer(coords, now) {
  const today = timesFor(coords, now).find((p) => p.time > now);
  if (today) return today;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return timesFor(coords, tomorrow)[0];
}

function countdown(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} menit lagi` : `${m} menit lagi`;
}

export default function App() {
  const [place, setPlace] = useState(null);
  const [message, setMessage] = useState('Mencari lokasi…');
  const [now, setNow] = useState(new Date());
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let next = null;
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.granted) {
        try {
          const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          const point = { latitude: coords.latitude, longitude: coords.longitude };
          const [geo] = await Location.reverseGeocodeAsync(point).catch(() => []);
          next = { ...point, city: geo?.city || geo?.subregion || 'Lokasi saat ini' };
          await AsyncStorage.setItem('place', JSON.stringify(next));
        } catch {}
      }
      const usedCache = !next;
      if (!next) next = JSON.parse(await AsyncStorage.getItem('place'));
      if (!next) {
        setMessage('Lokasi belum tersedia. Aktifkan GPS dan izin lokasi, lalu coba lagi.');
        return;
      }
      setPlace(next);
      const ok = await scheduleAdzan(next);
      setMessage(
        !ok ? 'Izin notifikasi ditolak. Aktifkan di Pengaturan agar adzan berbunyi.'
          : usedCache ? 'Memakai lokasi terakhir yang tersimpan.' : ''
      );
    } catch (e) {
      setMessage(`Gagal memuat jadwal: ${e.message}`);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    refresh();
    registerBackground().catch(() => {});
    const timer = setInterval(() => setNow(new Date()), 15000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { setNow(new Date()); refresh(); }
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, [refresh]);

  const next = place && nextPrayer(place, now);

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <StatusBar style="light" />
      {place && (
        <>
          <Text style={s.city}>{place.city}</Text>
          <Text style={s.date}>{now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
          <View style={s.hero}>
            <Text style={s.heroName}>{next.name}</Text>
            <Text style={s.heroTime}>{hhmm(next.time)}</Text>
            <Text style={s.heroName}>{countdown(next.time - now)}</Text>
          </View>
          {timesFor(place, now).map((p) => (
            <View key={p.key} style={[s.row, p.time.getTime() === next.time.getTime() && s.active]}>
              <Text style={s.rowText}>{p.name}</Text>
              <Text style={s.rowText}>{hhmm(p.time)}</Text>
            </View>
          ))}
        </>
      )}
      {!!message && <Text style={s.message}>{message}</Text>}
      <Pressable style={s.button} onPress={refresh} accessibilityRole="button">
        <Text style={s.buttonText}>Perbarui lokasi</Text>
      </Pressable>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#1B2150' },
  content: { padding: 24, paddingTop: 64 },
  city: { color: '#FFFFFF', fontSize: 28, fontWeight: '700' },
  date: { color: '#B9C0F0', fontSize: 16, marginTop: 4 },
  hero: { alignItems: 'center', paddingVertical: 40 },
  heroName: { color: '#FFC98B', fontSize: 18 },
  heroTime: { color: '#FFFFFF', fontSize: 80, fontWeight: '200', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, borderRadius: 12 },
  active: { backgroundColor: '#3A428A' },
  rowText: { color: '#FFFFFF', fontSize: 18, fontVariant: ['tabular-nums'] },
  message: { color: '#FFC98B', marginTop: 16, fontSize: 15 },
  button: { marginTop: 24, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#7C86D9', alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16 },
});
