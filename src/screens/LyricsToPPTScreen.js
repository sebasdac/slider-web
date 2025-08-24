import React, { useMemo, useRef, useState } from 'react';
import {
  SafeAreaView, Text, TextInput, TouchableOpacity, ScrollView,
  Alert, ActivityIndicator
} from 'react-native';
import * as Sharing from 'expo-sharing';

import WebExtractorModal from '../components/WebExtractorModal';
import {
  DEFAULT_TITLE,
  JINA_READER_PREFIX,
  ALLO_PREFIX,
  normalizeUrl,
  fetchWithTimeout,
  htmlToPlainText,
  deriveNiceTitle,
  refineToLyrics,
  isLetrasUrl,
  isSovereignGraceUrl,
  extractLyricsHtmlBlockFromLetras,
  extractLyricsBlockFromSovereignGrace,
} from '../lib/lyrics';
import { createLyricsPpt } from '../lib/ppt';

export default function LyricsToPPTScreen() {
  const [url, setUrl] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [loading, setLoading] = useState(false);
  const [linesPerSlide, setLinesPerSlide] = useState('7');
  const [fontSize, setFontSize] = useState('44');

  const [showExtractor, setShowExtractor] = useState(false);
  const [extractUrl, setExtractUrl] = useState('');

  const isLetras = useMemo(() => isLetrasUrl(url), [url]);
  const isSovGrace = useMemo(() => isSovereignGraceUrl(url), [url]);

  const openWebExtractor = (u) => {
    setExtractUrl(u);
    setShowExtractor(true);
  };

  const onExtractorResult = (data) => {
    try {
      const nice = deriveNiceTitle({ url: data.url, html: null, plainText: data.title + '\n' + data.text });
      if (nice && title === DEFAULT_TITLE) setTitle(nice.slice(0, 80));
      const refined = refineToLyrics(data.text || '');
      if (!refined) throw new Error('Empty after cleaning');
      setLyrics(refined);
      setShowExtractor(false);
    } catch (err) {
      Alert.alert('Extractor error', String(err?.message || err));
      setShowExtractor(false);
    }
  };

  const fetchLyricsFromUrl = async () => {
    const rawUrl = normalizeUrl(url);
    if (!rawUrl) {
      Alert.alert('Missing URL', 'Paste a lyrics page URL.');
      return;
    }
    try {
      setLoading(true);

      // 1) Jina (readable text)
      const jinaUrl = JINA_READER_PREFIX + rawUrl;
      let resp = await fetchWithTimeout(jinaUrl);
      if (resp.ok) {
        const text = await resp.text();
        if (title === DEFAULT_TITLE) {
          const nice = deriveNiceTitle({ url: rawUrl, html: null, plainText: text });
          if (nice) setTitle(nice.slice(0, 80));
        }

        let refinedText = text;
        if (isSovGrace) {
          // try to cut to the "Lyrics" window
          const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
          let start = lines.findIndex((l) => /^lyrics$/i.test(l));
          if (start === -1) start = 0;
          let end = lines.length;
          const stops = [/^download lyrics/i, /^songwriters/i, /^themes/i, /^scripture/i];
          for (let i = start + 1; i < lines.length; i++) {
            if (stops.some((rx) => rx.test(lines[i]))) { end = i; break; }
          }
          refinedText = lines.slice(start, end).join('\n');
        }

        const finalLyrics = refineToLyrics(refinedText);
        if (!finalLyrics) throw new Error("Couldn't detect lyrics in that page.");
        setLyrics(finalLyrics);
        return;
      }

      // 2) AllOrigins (raw HTML)
      const alloUrl = ALLO_PREFIX + encodeURIComponent(rawUrl);
      resp = await fetchWithTimeout(alloUrl);
      if (resp.ok) {
        const html = await resp.text();
        if (title === DEFAULT_TITLE) {
          const nice = deriveNiceTitle({ url: rawUrl, html, plainText: null });
          if (nice) setTitle(nice.slice(0, 80));
        }

        let refinedText = '';
        if (isLetras) {
          const block = extractLyricsHtmlBlockFromLetras(html);
          refinedText = block || htmlToPlainText(html);
        } else if (isSovGrace) {
          const block = extractLyricsBlockFromSovereignGrace(html);
          refinedText = block || htmlToPlainText(html);
        } else {
          refinedText = htmlToPlainText(html);
        }

        const finalLyrics = refineToLyrics(refinedText);
        if (!finalLyrics) throw new Error("Couldn't detect lyrics in that page.");
        setLyrics(finalLyrics);
        return;
      }

      // 3) Fallback: WebView extractor
      openWebExtractor(rawUrl);
    } catch (e) {
      openWebExtractor(rawUrl);
    } finally {
      setLoading(false);
    }
  };

  const makePpt = async () => {
    const raw = (lyrics || '').trim();
    if (!raw) {
      Alert.alert('No lyrics', "Paste lyrics or use 'Fetch from URL' first.");
      return;
    }
    const lines = raw.split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
    try {
      setLoading(true);
      const uri = await createLyricsPpt({
        title: title || DEFAULT_TITLE,
        lines,
        linesPerSlide,
        fontSize,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri);
      } else {
        Alert.alert('Saved', `Saved to: ${uri}`);
      }
    } catch (e) {
      Alert.alert('Failed to create PPTX', `${e?.message || e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0b0b0c' }}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ color: 'white', fontSize: 22, fontWeight: '800', marginBottom: 8 }}>
          Lyrics ➜ PowerPoint (Expo)
        </Text>

        <Text style={{ color: '#aaa', marginTop: 6 }}>Song title (optional)</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Song title"
          placeholderTextColor="#777"
          style={styles.input}
        />

        <Text style={{ color: '#aaa', marginTop: 16 }}>Paste lyrics URL (optional)</Text>
        <TextInput
          value={url}
          onChangeText={setUrl}
          placeholder="https://www.letras.com/passion/glorioso-dia/"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholderTextColor="#777"
          style={styles.input}
        />

        <TouchableOpacity onPress={fetchLyricsFromUrl} style={styles.btn}>
          {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.btnTxt}>Fetch from URL</Text>}
        </TouchableOpacity>

        <Text style={{ color: '#aaa', marginTop: 16 }}>Or paste lyrics directly</Text>
        <TextInput
          value={lyrics}
          onChangeText={setLyrics}
          placeholder="Paste lyrics here..."
          placeholderTextColor="#777"
          style={[styles.input, { height: 220, textAlignVertical: 'top' }]}
          multiline
        />

        <Text style={{ color: '#aaa', marginTop: 16 }}>Lines per slide</Text>
        <TextInput
          value={linesPerSlide}
          onChangeText={setLinesPerSlide}
          keyboardType="number-pad"
          placeholder="7"
          placeholderTextColor="#777"
          style={styles.input}
        />

        <Text style={{ color: '#aaa', marginTop: 16 }}>Font size</Text>
        <TextInput
          value={fontSize}
          onChangeText={setFontSize}
          keyboardType="number-pad"
          placeholder="44"
          placeholderTextColor="#777"
          style={styles.input}
        />

        <TouchableOpacity onPress={makePpt} style={[styles.btn, { marginTop: 18, backgroundColor: '#38bdf8' }]}>
          {loading ? <ActivityIndicator color="#000" /> : <Text style={styles.btnTxt}>Create PowerPoint</Text>}
        </TouchableOpacity>
      </ScrollView>

      <WebExtractorModal
        visible={showExtractor}
        url={extractUrl}
        onClose={() => setShowExtractor(false)}
        onResult={onExtractorResult}
      />
    </SafeAreaView>
  );
}

const styles = {
  input: {
    backgroundColor: '#141417',
    color: 'white',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#2a2a2e',
  },
  btn: {
    marginTop: 12,
    backgroundColor: '#22c55e',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnTxt: { color: '#0b0b0c', fontWeight: '700', fontSize: 16 },
};
