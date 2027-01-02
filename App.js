import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { scheduleAdzan, sendTestNotification, timesFor } from './prayer';
import { registerBackground } from './background';

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function nextPrayer(coords, now) {
  const today = timesFor(coords, now).find((p) => p.time > now);
  if (today) return today;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return timesFor(coords, tomorrow)[0];
}

function countdown(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} jam ${m % 60} menit lagi` : `${m} menit lagi`;
}

const TABS = [
  { key: 'schedule', label: 'Jadwal', glyph: '◷' },
  { key: 'quran', label: "Al-Qur'an", glyph: '۞' },
  { key: 'readings', label: 'Bacaan', glyph: '▤' },
];

function Header({ eyebrow, title, subtitle }) {
  return (
    <View style={s.header}>
      <View style={s.brandMark}><Text style={s.brandGlyph}>✦</Text></View>
      <View style={s.headerCopy}>
        <Text style={s.eyebrow}>{eyebrow}</Text>
        <Text style={s.pageTitle}>{title}</Text>
        {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
      </View>
    </View>
  );
}

const FATIHAH = [
  { arabic: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ', id: 'Dengan nama Allah Yang Maha Pengasih lagi Maha Penyayang.', en: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.' },
  { arabic: 'اَلْحَمْدُ لِلّٰهِ رَبِّ الْعٰلَمِيْنَۙ', id: 'Segala puji bagi Allah, Tuhan semesta alam.', en: '[All] praise is [due] to Allah, Lord of the worlds.' },
  { arabic: 'الرَّحْمٰنِ الرَّحِيْمِۙ', id: 'Yang Maha Pengasih lagi Maha Penyayang,', en: 'The Entirely Merciful, the Especially Merciful,' },
  { arabic: 'مٰلِكِ يَوْمِ الدِّيْنِۗ', id: 'Pemilik hari Pembalasan.', en: 'Sovereign of the Day of Recompense.' },
  { arabic: 'اِيَّاكَ نَعْبُدُ وَاِيَّاكَ نَسْتَعِيْنُۗ', id: 'Hanya kepada Engkaulah kami menyembah dan hanya kepada Engkaulah kami memohon pertolongan.', en: 'It is You we worship and You we ask for help.' },
  { arabic: 'اِهْدِنَا الصِّرَاطَ الْمُسْتَقِيْمَۙ', id: 'Bimbinglah kami ke jalan yang lurus,', en: 'Guide us to the straight path.' },
  { arabic: 'صِرَاطَ الَّذِيْنَ اَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوْبِ عَلَيْهِمْ وَلَا الضَّاۤلِّيْنَ ࣖ', id: '(Yaitu) jalan orang-orang yang telah Engkau beri nikmat, bukan (jalan) mereka yang dimurkai dan bukan (pula jalan) mereka yang sesat.', en: 'The path of those upon whom You have bestowed favor, not of those who have evoked anger or of those who are astray.' },
];

function PlaceholderPage({ kind }) {
  if (kind === 'quran') {
    return (
      <View style={s.quranPage}>
        <View style={s.surahHeading}>
          <Text style={s.surahEyebrow}>SURAH 01 · MAKKIYAH · 7 AYAT</Text>
          <Text style={s.surahName}>الفاتحة</Text>
          <Text style={s.surahTitle}>Al-Fatihah</Text>
          <Text style={s.surahSubtitle}>Pembuka</Text>
        </View>
        {FATIHAH.map((verse, index) => (
          <View key={index} style={s.verseCard}>
            <View style={s.verseNumber}><Text style={s.verseNumberText}>{index + 1}</Text></View>
            <Text style={s.verseArabic}>{verse.arabic}</Text>
            <Text style={s.translationLabel}>INDONESIA</Text>
            <Text style={s.translationText}>{verse.id}</Text>
            <Text style={s.translationLabel}>ENGLISH · SAHEEH INTERNATIONAL</Text>
            <Text style={s.translationText}>{verse.en}</Text>
          </View>
        ))}
        <Text style={s.sourceNote}>Teks Arab dan terjemahan Indonesia: Al-Qur’an Digital Kemenag RI. Terjemahan Inggris: Saheeh International. Periksa kembali sumber dan ketentuan penggunaan sebelum rilis publik.</Text>
      </View>
    );
  }
  return (
    <View style={s.placeholderWrap}>
      <View style={s.placeholderCard}>
        <View style={s.placeholderSymbol}><Text style={s.placeholderGlyph}>▤</Text></View>
        <Text style={s.placeholderTitle}>Bacaan Ibadah</Text>
        <Text style={s.placeholderText}>Kumpulan panduan wudhu, bacaan salat, dzikir, dan doa sehari-hari.</Text>
        <View style={s.comingSoon}><Text style={s.comingSoonText}>SEGERA HADIR</Text></View>
      </View>
    </View>
  );
}

export default function App() {
  const [place, setPlace] = useState(null);
  const [message, setMessage] = useState('Mencari lokasi…');
  const [notificationInfo, setNotificationInfo] = useState('');
  const [testing, setTesting] = useState(false);
  const [now, setNow] = useState(new Date());
  const [activeTab, setActiveTab] = useState('schedule');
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
      const result = await scheduleAdzan(next);
      setNotificationInfo(`Jadwal tersimpan di Android: ${result.scheduled} notifikasi`);
      setMessage(
        !result.granted ? 'Izin notifikasi ditolak. Aktifkan di Pengaturan agar adzan berbunyi.'
          : usedCache ? 'Memakai lokasi terakhir yang tersimpan.' : ''
      );
    } catch (e) {
      setMessage(`Gagal memuat jadwal: ${e.message}`);
      setNotificationInfo('Status penjadwalan tidak dapat dibaca.');
    } finally {
      busy.current = false;
    }
  }, []);

  const testNotification = useCallback(async () => {
    if (testing) return;
    setTesting(true);
    try {
      await sendTestNotification();
      setMessage('Notifikasi tes dijadwalkan. Seharusnya muncul sekitar 5 detik lagi.');
    } catch (e) {
      setMessage(`Tes notifikasi gagal: ${e.message}`);
    } finally {
      setTesting(false);
    }
  }, [testing]);

  useEffect(() => {
    refresh();
    registerBackground().catch(() => {});
    const timer = setInterval(() => setNow(new Date()), 15000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') { setNow(new Date()); refresh(); }
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, [refresh]);

  const next = place && nextPrayer(place, now);
  const isSchedule = activeTab === 'schedule';

  return (
    <View style={s.screen}>
      <StatusBar style="dark" />
      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {isSchedule ? (
          <>
            <Header
              eyebrow="ASSALAMUALAIKUM"
              title="Jadwal Solat"
              subtitle={place?.city || 'Menyiapkan lokasi…'}
            />
            <View style={s.dateLine}>
              <Text style={s.dateText}>{now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
              <View style={s.liveDot} />
              <Text style={s.liveText}>WAKTU LOKAL</Text>
            </View>

            <View style={s.hero}>
              <View style={s.heroTop}>
                <Text style={s.heroLabel}>WAKTU SOLAT BERIKUTNYA</Text>
                <Text style={s.heroMoon}>☾</Text>
              </View>
              <Text style={s.heroName}>{next?.name || 'Memuat jadwal'}</Text>
              <Text style={s.heroTime}>{next ? hhmm(next.time) : '--:--'}</Text>
              <View style={s.heroBottom}>
                <Text style={s.heroCountdown}>{next ? countdown(next.time - now) : 'Menunggu lokasi GPS'}</Text>
                <Text style={s.heroZone}>WIB</Text>
              </View>
            </View>

            <View style={s.sectionHeading}>
              <Text style={s.sectionTitle}>Hari ini</Text>
              <Text style={s.sectionHint}>5 waktu solat</Text>
            </View>
            <View style={s.prayerCard}>
              {place ? timesFor(place, now).map((prayer, index) => {
                const isNext = next && prayer.time.getTime() === next.time.getTime();
                return (
                  <View key={prayer.key} style={[s.prayerRow, index === 4 && s.lastPrayerRow, isNext && s.nextPrayerRow]}>
                    <View style={s.prayerNameWrap}>
                      <View style={[s.prayerDot, isNext && s.prayerDotActive]} />
                      <Text style={[s.prayerName, isNext && s.prayerNameActive]}>{prayer.name}</Text>
                      {isNext && <Text style={s.nextTag}>SELANJUTNYA</Text>}
                    </View>
                    <Text style={[s.prayerTime, isNext && s.prayerTimeActive]}>{hhmm(prayer.time)}</Text>
                  </View>
                );
              }) : (
                <View style={s.emptySchedule}><Text style={s.emptyText}>Jadwal akan tampil setelah lokasi ditemukan.</Text></View>
              )}
            </View>

            {!!notificationInfo && <Text style={s.info}>{notificationInfo}</Text>}
            {!!message && <Text style={s.message}>{message}</Text>}

            <View style={s.actions}>
              <Pressable style={s.primaryButton} onPress={refresh} accessibilityRole="button">
                <Text style={s.primaryButtonText}>Perbarui lokasi & jadwal</Text>
              </Pressable>
              <Pressable style={s.secondaryButton} onPress={testNotification} accessibilityRole="button" disabled={testing}>
                <Text style={s.secondaryButtonText}>{testing ? 'Menjadwalkan tes…' : 'Tes notifikasi'}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Header
              eyebrow="PANDUAN IBADAH HARIAN"
              title={isQuran ? "Al-Qur'an" : 'Bacaan Ibadah'}
              subtitle={isQuran ? 'Baca, pahami, dan tadabburi.' : 'Bekal ibadah sehari-hari.'}
            />
            <PlaceholderPage kind={activeTab} />
          </>
        )}
      </ScrollView>

      <View style={s.bottomDock}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[s.tabButton, active && s.tabButtonActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[s.tabGlyph, active && s.tabGlyphActive]}>{tab.glyph}</Text>
              <Text style={[s.tabLabel, active && s.tabLabelActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F6F3' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 58, paddingBottom: 124 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 28 },
  brandMark: { width: 48, height: 48, borderRadius: 17, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center', marginRight: 13 },
  brandGlyph: { color: '#FFFFFF', fontSize: 26, lineHeight: 30 },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#777771', fontSize: 10, fontWeight: '700', letterSpacing: 1.7, marginBottom: 4 },
  pageTitle: { color: '#171717', fontSize: 25, fontWeight: '700', letterSpacing: -0.7 },
  subtitle: { color: '#777771', fontSize: 13, marginTop: 3 },
  dateLine: { flexDirection: 'row', alignItems: 'center', marginBottom: 15 },
  dateText: { color: '#686862', fontSize: 13, textTransform: 'capitalize' },
  liveDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#171717', marginLeft: 10, marginRight: 5 },
  liveText: { color: '#8A8A83', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  hero: { backgroundColor: '#171717', borderRadius: 27, paddingHorizontal: 23, paddingTop: 21, paddingBottom: 19, marginBottom: 27 },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { color: '#A8A8A1', fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  heroMoon: { color: '#FFFFFF', fontSize: 22 },
  heroName: { color: '#FFFFFF', fontSize: 19, fontWeight: '500', marginTop: 18 },
  heroTime: { color: '#FFFFFF', fontSize: 57, fontWeight: '300', letterSpacing: -2, fontVariant: ['tabular-nums'], marginTop: 1 },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
  heroCountdown: { color: '#C8C8C2', fontSize: 12 },
  heroZone: { color: '#A8A8A1', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: '#171717', fontSize: 17, fontWeight: '700' },
  sectionHint: { color: '#8A8A83', fontSize: 11 },
  prayerCard: { backgroundColor: '#FFFFFF', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 5, borderWidth: 1, borderColor: '#ECECE8' },
  prayerRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEEEEA', paddingHorizontal: 5 },
  lastPrayerRow: { borderBottomWidth: 0 },
  nextPrayerRow: { backgroundColor: '#F5F5F1', borderRadius: 13, borderBottomWidth: 0, marginVertical: 4, paddingHorizontal: 10 },
  prayerNameWrap: { flexDirection: 'row', alignItems: 'center' },
  prayerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D2D2CC', marginRight: 11 },
  prayerDotActive: { backgroundColor: '#171717' },
  prayerName: { color: '#62625D', fontSize: 15 },
  prayerNameActive: { color: '#171717', fontWeight: '700' },
  nextTag: { color: '#777771', fontSize: 8, fontWeight: '700', letterSpacing: 0.7, marginLeft: 8 },
  prayerTime: { color: '#343430', fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  prayerTimeActive: { color: '#111111' },
  emptySchedule: { padding: 20 },
  emptyText: { color: '#777771', fontSize: 13, textAlign: 'center' },
  info: { color: '#777771', marginTop: 15, fontSize: 11, textAlign: 'center' },
  message: { color: '#55554F', marginTop: 8, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 17, gap: 9 },
  primaryButton: { flex: 1, backgroundColor: '#171717', borderRadius: 15, paddingVertical: 15, alignItems: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  secondaryButton: { borderRadius: 15, paddingVertical: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: '#DADAD4' },
  secondaryButtonText: { color: '#33332F', fontSize: 12, fontWeight: '600' },
  bottomDock: { position: 'absolute', left: 22, right: 22, bottom: 16, minHeight: 68, borderRadius: 23, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9E9E4', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 8, elevation: 9, shadowColor: '#000000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 5 } },
  tabButton: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 17, marginHorizontal: 3 },
  tabButtonActive: { backgroundColor: '#171717' },
  tabGlyph: { color: '#777771', fontSize: 19, lineHeight: 23 },
  tabGlyphActive: { color: '#FFFFFF' },
  tabLabel: { color: '#777771', fontSize: 10, fontWeight: '600', marginTop: 2 },
  tabLabelActive: { color: '#FFFFFF' },
  quranPage: { paddingTop: 4, paddingBottom: 24 },
  surahHeading: { backgroundColor: '#171717', borderRadius: 22, padding: 22, alignItems: 'center', marginBottom: 14 },
  surahEyebrow: { color: '#BDBDB6', fontSize: 9, fontWeight: '700', letterSpacing: 1.2 },
  surahName: { color: '#FFFFFF', fontSize: 34, marginTop: 12, marginBottom: 3 },
  surahTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
  surahSubtitle: { color: '#BDBDB6', fontSize: 12, marginTop: 3 },
  verseCard: { backgroundColor: '#FFFFFF', borderRadius: 19, borderWidth: 1, borderColor: '#ECECE8', padding: 18, marginBottom: 11 },
  verseNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#F1F1ED', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  verseNumberText: { color: '#171717', fontSize: 12, fontWeight: '700' },
  verseArabic: { color: '#171717', fontSize: 27, lineHeight: 54, textAlign: 'right', writingDirection: 'rtl', marginBottom: 13 },
  translationLabel: { color: '#85857D', fontSize: 9, fontWeight: '700', letterSpacing: 1, marginTop: 9, marginBottom: 4 },
  translationText: { color: '#343430', fontSize: 13, lineHeight: 21 },
  sourceNote: { color: '#777771', fontSize: 10, lineHeight: 16, marginTop: 5, paddingHorizontal: 3 },
  placeholderWrap: { minHeight: 340, justifyContent: 'center', paddingTop: 32, paddingBottom: 24 },
  placeholderCard: { backgroundColor: '#FFFFFF', borderRadius: 26, borderWidth: 1, borderColor: '#ECECE8', padding: 25, alignItems: 'center' },
  placeholderSymbol: { width: 70, height: 70, borderRadius: 24, backgroundColor: '#F2F2EE', alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  placeholderGlyph: { color: '#171717', fontSize: 34 },
  placeholderTitle: { color: '#171717', fontSize: 21, fontWeight: '700' },
  placeholderText: { color: '#777771', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 9 },
  comingSoon: { marginTop: 20, backgroundColor: '#F2F2EE', borderRadius: 30, paddingHorizontal: 15, paddingVertical: 8 },
  comingSoonText: { color: '#55554F', fontSize: 9, fontWeight: '700', letterSpacing: 1.2 },
});
