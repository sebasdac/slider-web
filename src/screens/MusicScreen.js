import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Alert, StyleSheet,
  SafeAreaView, ActivityIndicator, StatusBar, ScrollView
} from 'react-native';
import * as MediaLibrary from 'expo-media-library';
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';

const TRANSITIONS = ['none', 'crossfade', 'fadeOutIn'];
const REPEAT_MODES = ['off', 'one', 'all'];

const GradientBackground = ({ children, colors = ['#1a1a2e', '#16213e', '#0f3460'] }) => (
  <LinearGradient colors={colors} style={styles.gradientContainer}>
    {children}
  </LinearGradient>
);

const SectionHeader = ({ title, icon }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionHeaderIcon}>{icon}</Text>
    <Text style={styles.sectionHeaderText}>{title}</Text>
  </View>
);

const GlassCard = ({ children, style }) => (
  <View style={[styles.glassCard, style]}>{children}</View>
);

const PulsingDot = ({ isActive }) => (
  <View style={[styles.pulsingDot, isActive && styles.pulsingDotActive]} />
);

export default function PlaylistQueueScreen() {
  // permisos
  const [permissionResp, requestPermission] = MediaLibrary.usePermissions();

  // datos
  const [loading, setLoading] = useState(true);
  const [library, setLibrary] = useState([]);
  const [queue, setQueue] = useState([]);

  // reproducción
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  // transiciones
  const [transition, setTransition] = useState('crossfade');
  const [transitionMs, setTransitionMs] = useState(4000);

  // progreso
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const wasPlayingRef = useRef(false);

  // opciones
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState('off');

  // refs
  const currentSoundRef = useRef(null);
  const crossfadeTimerRef = useRef(null);

  // util
  const num = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

  // -------- audio helpers --------
  const cleanupPlayers = async () => {
    if (crossfadeTimerRef.current) {
      clearInterval(crossfadeTimerRef.current);
      crossfadeTimerRef.current = null;
    }
    
    try {
      await currentSoundRef.current?.unloadAsync?.();
    } catch {}
    
    currentSoundRef.current = null;
    setPositionMs(0);
    setDurationMs(0);
  };

  const scanAudioLibrary = async () => {
    const out = [];
    let page = null;
    do {
      page = await MediaLibrary.getAssetsAsync({
        mediaType: 'audio',
        first: 300,
        sortBy: MediaLibrary.SortBy.title,
        after: page?.endCursor,
      });
      page.assets.forEach((a) => out.push({
        id: a.id,
        uri: a.uri,
        filename: a.filename ?? `audio-${a.id}`,
        duration: a.duration ? a.duration * 1000 : undefined,
      }));
    } while (page.hasNextPage);
    return out;
  };

  const loadSound = async (uri) => {
    const s = new Audio.Sound();
    await s.loadAsync(
      { uri },
      { shouldPlay: false, volume: 1, progressUpdateIntervalMillis: 250, isLooping: false }
    );
    s.setOnPlaybackStatusUpdate((st) => {
      if (!st?.isLoaded) return;
      if (!isSeeking) {
        setPositionMs(num(st.positionMillis));
        setDurationMs(num(st.durationMillis));
      }
      if (st.didJustFinish && !st.isLooping) handleTrackEnd().catch(() => {});
    });
    await s.setIsLoopingAsync(repeatMode === 'one').catch(() => {});
    return s;
  };

  const fade = async (sound, from, to, ms) => {
    const steps = Math.max(5, Math.floor(num(ms, 0) / 50));
    const delta = (to - from) / steps;
    let current = from;
    for (let i = 0; i < steps; i++) {
      current += delta;
      try { await sound.setVolumeAsync(Math.max(0, Math.min(1, current))); } catch {}
      await new Promise(r => setTimeout(r, 50));
    }
  };

  const crossfadeTo = async (nextSound, ms) => {
    const curr = currentSoundRef.current;
    if (!curr) {
      await nextSound.playAsync();
      currentSoundRef.current = nextSound;
      return;
    }
    await nextSound.setVolumeAsync(0);
    await nextSound.playAsync();

    const steps = Math.max(5, Math.floor(num(ms, 0) / 50));
    const delta = 1 / steps;
    let i = 0;

    if (crossfadeTimerRef.current) clearInterval(crossfadeTimerRef.current);
    crossfadeTimerRef.current = setInterval(async () => {
      i += 1;
      const vNext = Math.min(1, i * delta);
      const vCurr = Math.max(0, 1 - i * delta);
      try {
        await nextSound.setVolumeAsync(vNext);
        await curr.setVolumeAsync(vCurr);
      } catch {}
      if (i >= steps) {
        clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
        try { await curr.stopAsync(); } catch {}
        try { await curr.unloadAsync(); } catch {}
        currentSoundRef.current = nextSound;
      }
    }, 50);
  };

  const startTrack = async (index) => {
    const track = queue[index];
    if (!track) {
      Alert.alert('Sin pista', 'Agrega canciones a la cola para reproducir.');
      return;
    }

    await cleanupPlayers();
    const s = await loadSound(track.uri);
    currentSoundRef.current = s;

    // asegurar duración inicial
    const st0 = await s.getStatusAsync();
    setDurationMs(num(st0?.durationMillis, 0));
    setPositionMs(0);

    await s.playAsync();
    setCurrentIndex(index);
    setIsPlaying(true);
  };

  // NUEVO: reanudar si ya hay sonido cargado
  const resumeOrStart = async () => {
    const s = currentSoundRef.current;
    if (s) {
      const st = await s.getStatusAsync();
      if (st?.isLoaded) {
        try { await s.playAsync(); setIsPlaying(true); return; } catch {}
      }
    }
    // si no hay sonido o no está cargado, arrancar desde currentIndex o 0
    const idx = queue[currentIndex] ? currentIndex : 0;
    await startTrack(idx);
  };

  const getNextIndex = () => {
    if (!queue.length) return -1;
    if (shuffleOn) {
      if (queue.length === 1) return currentIndex;
      let r = Math.floor(Math.random() * queue.length);
      if (r === currentIndex) r = (r + 1) % queue.length;
      return r;
    }
    if (currentIndex < queue.length - 1) return currentIndex + 1;
    return repeatMode === 'all' ? 0 : -1;
  };

  const getPrevIndex = () => {
    if (!queue.length) return -1;
    if (shuffleOn) {
      if (queue.length === 1) return currentIndex;
      let r = Math.floor(Math.random() * queue.length);
      if (r === currentIndex) r = (r + queue.length - 1) % queue.length;
      return r;
    }
    if (currentIndex > 0) return currentIndex - 1;
    return repeatMode === 'all' ? queue.length - 1 : -1;
  };

  const transitionTo = async (nextIndex) => {
    const nextTrack = queue[nextIndex];
    if (!nextTrack) return;

    const nextS = await loadSound(nextTrack.uri);

    switch (transition) {
      case 'none':
        try { await currentSoundRef.current?.stopAsync?.(); } catch {}
        try { await currentSoundRef.current?.unloadAsync?.(); } catch {}
        currentSoundRef.current = nextS;
        await nextS.playAsync();
        break;
      case 'fadeOutIn': {
        const curr = currentSoundRef.current;
        if (curr) {
          await fade(curr, 1, 0, Math.max(100, transitionMs / 2));
          try { await curr.stopAsync(); } catch {}
          try { await curr.unloadAsync(); } catch {}
        }
        currentSoundRef.current = nextS;
        await nextS.setVolumeAsync(0);
        await nextS.playAsync();
        await fade(nextS, 0, 1, Math.max(100, transitionMs / 2));
        break;
      }
      case 'crossfade':
      default:
        await crossfadeTo(nextS, transitionMs);
        break;
    }

    // asegurar duración mostrada de la nueva pista
    const st = await (currentSoundRef.current?.getStatusAsync?.() || Promise.resolve(null));
    setDurationMs(num(st?.durationMillis, 0));
    setPositionMs(num(st?.positionMillis, 0));

    setCurrentIndex(nextIndex);
    setIsPlaying(true);
  };

  const handleTrackEnd = async () => {
    if (repeatMode === 'one') return;
    const ni = getNextIndex();
    if (ni === -1) { setIsPlaying(false); return; }
    await transitionTo(ni);
  };

  const pause = async () => {
    try { await currentSoundRef.current?.pauseAsync?.(); } catch {}
    setIsPlaying(false);
  };

  const stop = async () => {
    setIsPlaying(false);
    await cleanupPlayers();
  };

  const seekTo = async (ms) => {
    const s = currentSoundRef.current;
    if (!s) return;
    const st = await s.getStatusAsync();
    const dur = num(st?.durationMillis, durationMs);
    const target = Math.max(0, Math.min(num(ms, 0), dur || 0));
    try { await s.setPositionAsync(target); } catch {}
    setPositionMs(target);
  };

  const seekBy = async (delta) => {
    const s = currentSoundRef.current;
    if (!s) return;
    const wasPlaying = isPlaying;
    const st = await s.getStatusAsync();
    const cur = num(st?.positionMillis, positionMs);
    await seekTo(cur + delta);
    if (wasPlaying) { try { await s.playAsync(); setIsPlaying(true); } catch {} }
  };

  // -------- efectos --------
  useEffect(() => {
    (async () => {
      try {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          staysActiveInBackground: true,
          interruptionModeIOS: InterruptionModeIOS.DuckOthers,
          playsInSilentModeIOS: true,
          shouldDuckAndroid: true,
          interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
          playThroughEarpieceAndroid: false,
        });

        if (!permissionResp || !permissionResp.granted) {
          const resp = await requestPermission();
          if (!resp?.granted) {
            Alert.alert('Permiso requerido', 'Concede acceso a tu biblioteca para listar canciones.');
            setLoading(false);
            return;
          }
        }
        const tracks = await scanAudioLibrary();
        setLibrary(tracks);
      } catch (e) {
        console.error(e);
        Alert.alert('Error', 'No se pudo leer tu biblioteca de audio.');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    currentSoundRef.current?.setIsLoopingAsync?.(repeatMode === 'one');
  }, [repeatMode]);

  useEffect(() => () => { cleanupPlayers(); }, []);

  // -------- UI helpers --------
  const addToQueue = (t) => setQueue((q) => [...q, t]);

  const removeFromQueue = (index) => {
    setQueue((prev) => {
      const newQ = prev.filter((_, i) => i !== index);
      if (index === currentIndex) {
        stop();
        const nextIdx = Math.min(index, newQ.length - 1);
        setCurrentIndex(Math.max(0, nextIdx));
      } else if (index < currentIndex) {
        setCurrentIndex((ci) => Math.max(0, ci - 1));
      }
      return newQ;
    });
  };

  const toggleShuffle = () => setShuffleOn((s) => !s);
  const cycleRepeat = () => {
    const i = REPEAT_MODES.indexOf(repeatMode);
    const next = REPEAT_MODES[(i + 1) % REPEAT_MODES.length];
    setRepeatMode(next);
  };

  // -------- renders --------
  const renderLibraryItem = ({ item, index }) => (
    <TouchableOpacity
      activeOpacity={0.85}
      style={[styles.libraryItem, index % 2 === 0 && styles.libraryItemEven]}
      onPress={() => addToQueue(item)}
    >
      <View style={styles.trackIcon}><Text style={styles.trackIconText}>♪</Text></View>
      <View style={styles.trackInfo}>
        <Text numberOfLines={1} style={styles.trackTitle}>{item.filename}</Text>
        <Text style={styles.trackDuration}>{formatMs(num(item.duration, 0))}</Text>
      </View>
      <View style={styles.addButton}><Text style={styles.addButtonText}>+</Text></View>
    </TouchableOpacity>
  );

  const renderQueueItem = ({ item, index }) => {
    const isCurrent = index === currentIndex;
    return (
      <View style={[styles.queueItem, isCurrent && styles.currentQueueItem]}>
        <TouchableOpacity
          style={styles.queuePlayArea}
          activeOpacity={0.8}
          onPress={() => startTrack(index)}
        >
          <View style={styles.queueItemNumber}>
            <Text style={[styles.queueItemNumberText, isCurrent && styles.currentQueueItemText]}>
              {index + 1}
            </Text>
          </View>
          <View style={styles.queueTrackInfo}>
            <Text numberOfLines={1} style={[styles.queueTrackTitle, isCurrent && styles.currentQueueItemText]}>
              {item.filename}
            </Text>
            <PulsingDot isActive={isCurrent && isPlaying} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.removeButton}
          onPress={() => removeFromQueue(index)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          activeOpacity={0.9}
        >
          <Text style={styles.removeButtonText}>×</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const NowPlaying = () => {
    const currentTrack = queue[currentIndex];
    if (!currentTrack) return null;
    return (
      <GlassCard style={styles.nowPlayingCard}>
        <View style={styles.nowPlayingHeader}>
          <View style={styles.nowPlayingIcon}><Text style={styles.nowPlayingIconText}>🎵</Text></View>
          <View style={styles.nowPlayingInfo}>
            <Text style={styles.nowPlayingLabel}>Reproduciendo ahora</Text>
            <Text numberOfLines={1} style={styles.nowPlayingTitle}>{currentTrack.filename}</Text>
          </View>
        </View>
      </GlassCard>
    );
  };

  const ProgressSection = () => {
    const max = Math.max(1, num(durationMs, 0));
    const sliderValue = Math.min(num(positionMs, 0), max);
    return (
      <GlassCard style={styles.progressCard}>
        <View style={styles.progressInfo}>
          <Text style={styles.progressTime}>{formatMs(sliderValue)}</Text>
          <Text style={styles.progressTime}>{formatMs(max)}</Text>
        </View>
        <View style={styles.progressSliderContainer}>
          <Slider
            style={styles.progressSlider}
            minimumValue={0}
            maximumValue={max}
            value={sliderValue}
            onSlidingStart={async () => {
              wasPlayingRef.current = isPlaying;
              setIsSeeking(true);
              try { await currentSoundRef.current?.pauseAsync?.(); } catch {}
            }}
            onValueChange={() => {}}
            onSlidingComplete={async (v) => {
              const s = currentSoundRef.current;
              const st = s ? await s.getStatusAsync() : null;
              const dur = num(st?.durationMillis, durationMs);
              const target = Math.max(0, Math.min(num(v, 0), dur));
              try { await s?.setPositionAsync?.(target); } catch {}
              setPositionMs(target);
              setIsSeeking(false);
              if (wasPlayingRef.current) {
                try { await s?.playAsync?.(); setIsPlaying(true); } catch {}
              }
            }}
            minimumTrackTintColor="#00d4ff"
            maximumTrackTintColor="rgba(255,255,255,0.2)"
            thumbTintColor="#00d4ff"
          />
        </View>
      </GlassCard>
    );
  };

  const MainControls = () => (
    <GlassCard style={styles.controlsCard}>
      <View style={styles.mainControls}>
        <TouchableOpacity style={styles.seekButton} onPress={() => seekBy(-10000)}>
          <Text style={styles.seekButtonText}>⏪</Text>
          <Text style={styles.seekLabel}>10s</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={async () => {
          const pi = getPrevIndex(); if (pi !== -1) await transitionTo(pi);
        }}>
          <Text style={styles.controlButtonText}>⏮️</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.playButton, isPlaying && styles.playButtonActive]}
          onPress={async () => { isPlaying ? await pause() : await resumeOrStart(); }}
        >
          <Text style={styles.playButtonText}>{isPlaying ? '⏸️' : '▶️'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.controlButton} onPress={async () => {
          const ni = getNextIndex(); if (ni !== -1) await transitionTo(ni);
        }}>
          <Text style={styles.controlButtonText}>⏭️</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.seekButton} onPress={() => seekBy(10000)}>
          <Text style={styles.seekButtonText}>⏩</Text>
          <Text style={styles.seekLabel}>10s</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.secondaryControls}>
        <TouchableOpacity
          style={[styles.toggleButton, shuffleOn && styles.toggleButtonActive]}
          onPress={toggleShuffle}
        >
          <Text style={[styles.toggleButtonText, shuffleOn && styles.toggleButtonTextActive]}>
            🔀 {shuffleOn ? 'On' : 'Off'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.toggleButton, repeatMode !== 'off' && styles.toggleButtonActive]}
          onPress={cycleRepeat}
        >
          <Text style={[styles.toggleButtonText, repeatMode !== 'off' && styles.toggleButtonTextActive]}>
            {repeatMode === 'off' ? '🔁 Off' : repeatMode === 'one' ? '🔂 One' : '🔁 All'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.stopButton} onPress={stop}>
          <Text style={styles.stopButtonText}>⏹️</Text>
        </TouchableOpacity>
      </View>
    </GlassCard>
  );

  const TransitionSettings = () => {
    const val = Math.min(10000, Math.max(500, num(transitionMs, 4000)));
    return (
      <GlassCard style={styles.transitionCard}>
        <Text style={styles.transitionTitle}>Configuración de Transición</Text>

        <View style={styles.transitionButtons}>
          {TRANSITIONS.map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.transitionButton, transition === t && styles.transitionButtonActive]}
              onPress={() => setTransition(t)}
            >
              <Text style={[styles.transitionButtonText, transition === t && styles.transitionButtonTextActive]}>
                {t === 'none' ? 'Ninguna' : t === 'crossfade' ? 'Crossfade' : 'Fade Out/In'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {transition !== 'none' && (
          <View style={styles.durationSlider}>
            <Text style={styles.durationLabel}>Duración: {Math.round(val/100)/10}s</Text>
            <Slider
              minimumValue={500}
              maximumValue={10000}
              step={100}
              value={val}
              onValueChange={(v) => setTransitionMs(num(v, 4000))}
              minimumTrackTintColor="#00d4ff"
              maximumTrackTintColor="rgba(255,255,255,0.2)"
              thumbTintColor="#00d4ff"
              style={styles.durationSliderInput}
            />
          </View>
        )}
      </GlassCard>
    );
  };

  // -------- render principal --------
  if (loading) {
    return (
      <GradientBackground>
        <SafeAreaView style={styles.loadingContainer}>
          <StatusBar barStyle="light-content" />
          <ActivityIndicator size="large" color="#00d4ff" />
          <Text style={styles.loadingText}>Cargando biblioteca musical...</Text>
        </SafeAreaView>
      </GradientBackground>
    );
  }

  return (
    <GradientBackground>
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />

        {/* Scroll general para que puedas bajar a "Efectos" */}
        <ScrollView
          contentContainerStyle={{ paddingBottom: 48 }}
          showsVerticalScrollIndicator={false}
        >
          <SectionHeader title="Biblioteca Musical" icon="🎼" />
          {library.length === 0 ? (
            <GlassCard style={styles.emptyCard}>
              <Text style={styles.emptyText}>🎵</Text>
              <Text style={styles.emptyMessage}>No se encontraron audios en tu dispositivo</Text>
            </GlassCard>
          ) : (
            <GlassCard style={styles.libraryCard}>
              {/* Lista con scroll propio y anidado */}
              <FlatList
                data={library}
                keyExtractor={(item, idx) => `${item.id}-${idx}`}
                renderItem={renderLibraryItem}
                showsVerticalScrollIndicator
                nestedScrollEnabled
                initialNumToRender={20}
              />
              <TouchableOpacity
                style={[styles.clearButton, { marginTop: 8 }]}
                onPress={() => setQueue((q) => [...q, ...library.slice(0, 20)])}
              >
                <Text style={styles.clearButtonText}>➕ Añadir 20 primeras a la cola</Text>
              </TouchableOpacity>
            </GlassCard>
          )}

          <SectionHeader title="Reproductor" icon="🎧" />
          <NowPlaying />
          <ProgressSection />
          <MainControls />
          <TransitionSettings />

          <SectionHeader title="Cola de Reproducción" icon="📋" />
          {queue.length === 0 ? (
            <GlassCard style={styles.emptyCard}>
              <Text style={styles.emptyText}>🎶</Text>
              <Text style={styles.emptyMessage}>Tu cola está vacía</Text>
              <Text style={styles.emptySubtext}>Agrega canciones desde la biblioteca</Text>
            </GlassCard>
          ) : (
            <GlassCard style={styles.queueCard}>
              <FlatList
                data={queue}
                keyExtractor={(item, idx) => `${item.id}-${idx}`}
                renderItem={renderQueueItem}
                showsVerticalScrollIndicator
                nestedScrollEnabled
                initialNumToRender={20}
              />
              <TouchableOpacity style={styles.clearButton} onPress={stop}>
                <Text style={styles.clearButtonText}>⏹️ Detener y limpiar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.clearButton, { marginTop: 8 }]} onPress={() => { setQueue([]); setCurrentIndex(0); }}>
                <Text style={styles.clearButtonText}>🗑️ Limpiar Cola</Text>
              </TouchableOpacity>
            </GlassCard>
          )}
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

// Utils
function formatMs(ms) {
  const n = Number.isFinite(ms) ? ms : 0;
  if (n <= 0) return '0:00';
  const sec = Math.floor(n / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// estilos
const styles = StyleSheet.create({
  gradientContainer: { flex: 1 },
  container: { flex: 1, padding: 16 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#ffffff', fontSize: 16, marginTop: 16, fontWeight: '300' },

  glassCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 20,
    padding: 16,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', marginVertical: 12, paddingHorizontal: 4 },
  sectionHeaderIcon: { fontSize: 20, marginRight: 8 },
  sectionHeaderText: { color: '#ffffff', fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },

  // Biblioteca con scroll propio
  libraryCard: { height: 260, paddingVertical: 8 },
  libraryItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, borderRadius: 12, marginVertical: 2 },
  libraryItemEven: { backgroundColor: 'rgba(255, 255, 255, 0.03)' },
  trackIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0, 212, 255, 0.2)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  trackIconText: { color: '#00d4ff', fontSize: 16 },
  trackInfo: { flex: 1 },
  trackTitle: { color: '#ffffff', fontSize: 14, fontWeight: '500' },
  trackDuration: { color: 'rgba(255, 255, 255, 0.6)', fontSize: 12, marginTop: 2 },
  addButton: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#00d4ff', justifyContent: 'center', alignItems: 'center' },
  addButtonText: { color: '#ffffff', fontSize: 18, fontWeight: '600' },

  // Now playing
  nowPlayingCard: { marginBottom: 4 },
  nowPlayingHeader: { flexDirection: 'row', alignItems: 'center' },
  nowPlayingIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0, 212, 255, 0.3)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  nowPlayingIconText: { fontSize: 18 },
  nowPlayingInfo: { flex: 1 },
  nowPlayingLabel: { color: 'rgba(255, 255, 255, 0.7)', fontSize: 12, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 1 },
  nowPlayingTitle: { color: '#ffffff', fontSize: 16, fontWeight: '600', marginTop: 2 },

  // progreso
  progressCard: { marginVertical: 4 },
  progressInfo: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressTime: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 12, fontWeight: '500' },
  progressSliderContainer: { paddingHorizontal: 4 },
  progressSlider: { height: 40 },

  // controles
  controlsCard: { marginVertical: 4 },
  mainControls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 8, gap: 16 },
  seekButton: { alignItems: 'center', padding: 8 },
  seekButtonText: { color: '#00d4ff', fontSize: 20 },
  seekLabel: { color: 'rgba(255, 255, 255, 0.6)', fontSize: 10, fontWeight: '500', marginTop: 2 },
  controlButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255, 255, 255, 0.1)', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)' },
  controlButtonText: { color: '#ffffff', fontSize: 20 },
  playButton: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: 'rgba(0, 212, 255, 0.3)',
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 2, borderColor: '#00d4ff',
    shadowColor: '#00d4ff', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8,
  },
  playButtonActive: { backgroundColor: 'rgba(0, 212, 255, 0.5)', transform: [{ scale: 1.05 }] },
  playButtonText: { color: '#ffffff', fontSize: 24 },
  secondaryControls: {
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
    marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  toggleButton: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  toggleButtonActive: { backgroundColor: 'rgba(0, 212, 255, 0.3)', borderColor: '#00d4ff' },
  toggleButtonText: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 12, fontWeight: '500' },
  toggleButtonTextActive: { color: '#ffffff', fontWeight: '600' },
  stopButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.2)', justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  stopButtonText: { color: '#ef4444', fontSize: 16 },

  // transiciones
  transitionCard: { marginVertical: 4 },
  transitionTitle: { color: '#ffffff', fontSize: 16, fontWeight: '600', marginBottom: 12, textAlign: 'center' },
  transitionButtons: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 16 },
  transitionButton: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)',
    minWidth: 80,
  },
  transitionButtonActive: { backgroundColor: 'rgba(0, 212, 255, 0.3)', borderColor: '#00d4ff' },
  transitionButtonText: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 11, fontWeight: '500', textAlign: 'center' },
  transitionButtonTextActive: { color: '#ffffff', fontWeight: '600' },
  durationSlider: { paddingHorizontal: 8 },
  durationLabel: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 14, fontWeight: '500', textAlign: 'center', marginBottom: 8 },
  durationSliderInput: { height: 30 },

  // cola con scroll propio
  queueCard: { height: 300, paddingBottom: 8 },
  queueItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12, marginVertical: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.02)'
  },
  queuePlayArea: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  currentQueueItem: { backgroundColor: 'rgba(0, 212, 255, 0.15)', borderWidth: 1, borderColor: 'rgba(0, 212, 255, 0.3)' },
  queueItemNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255, 255, 255, 0.1)', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  queueItemNumberText: { color: 'rgba(255, 255, 255, 0.8)', fontSize: 12, fontWeight: '600' },
  currentQueueItemText: { color: '#00d4ff' },
  queueTrackInfo: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  queueTrackTitle: { color: '#ffffff', fontSize: 14, fontWeight: '500', flex: 1 },
  pulsingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255, 255, 255, 0.3)', marginLeft: 8 },
  pulsingDotActive: { backgroundColor: '#00d4ff', shadowColor: '#00d4ff', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 4, elevation: 4 },
  removeButton: { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(239, 68, 68, 0.25)', justifyContent: 'center', alignItems: 'center', marginLeft: 10 },
  removeButtonText: { color: '#ef4444', fontSize: 18, fontWeight: '800', lineHeight: 18 },

  // vacíos
  emptyCard: { alignItems: 'center', paddingVertical: 32 },
  emptyText: { fontSize: 48, marginBottom: 12 },
  emptyMessage: { color: '#ffffff', fontSize: 16, fontWeight: '500', textAlign: 'center', marginBottom: 4 },
  emptySubtext: { color: 'rgba(255, 255, 255, 0.6)', fontSize: 14, textAlign: 'center' },

  clearButton: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.4)',
    paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, marginTop: 12, alignSelf: 'center',
  },
  clearButtonText: { color: '#ef4444', fontSize: 14, fontWeight: '600', textAlign: 'center' },
});