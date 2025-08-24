// VocalRemoverRemoteScreen.js
import React, { useState, useCallback, useEffect } from "react";
import { View, Text, TouchableOpacity, TextInput, StyleSheet, Alert, ActivityIndicator, Switch } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import AsyncStorage from "@react-native-async-storage/async-storage";

const SERVER_KEY = "vocalstrip_server_url";
const DEFAULT_SERVER = "http://192.168.50.111:3000"; // sugerido: 10.0.2.2:3000 en emulador Android

export default function VocalRemoverRemoteScreen() {
  const [server, setServer] = useState(DEFAULT_SERVER); // <-- EDITABLE EN UI
  const [file, setFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState("");
  const [useAI, setUseAI] = useState(false);
  const [model, setModel] = useState("htdemucs");
  const [keepBass, setKeepBass] = useState(true);
  const [aggression, setAggression] = useState("200");
  const [bassCut, setBassCut] = useState("90");
  const [savedPath, setSavedPath] = useState(null);

  // Carga el server guardado
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(SERVER_KEY);
        if (saved) setServer(saved);
      } catch {}
    })();
  }, []);

  // Guarda el server al cambiar (debounce simple: al perder foco lo guardamos)
  const persistServer = useCallback(async (value) => {
    try { await AsyncStorage.setItem(SERVER_KEY, value); } catch {}
  }, []);

  const normalizedBase = useCallback(() => {
    const trimmed = (server || "").trim();
    if (!trimmed) return "";
    // si no trae protocolo, asumimos http://
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    // quitamos "/" final
    return withProto.replace(/\/+$/, "");
  }, [server]);

  const pickFile = useCallback(async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ["audio/*", "video/*"], copyToCacheDirectory: true });
    if (res.canceled) return;
    const f = res.assets?.[0];
    if (!f) return;
    setFile(f);
    setSavedPath(null);
  }, []);

  const run = useCallback(async () => {
    if (!file) { Alert.alert("Elige un archivo primero"); return; }

    const base = normalizedBase();
    if (!base) { Alert.alert("Servidor inválido", "Escribe una URL/IP de servidor válida."); return; }

    try {
      setProcessing(true);
      setProgress("Subiendo…");

      const uploadUrl = `${base}/process`;
      const form = new FormData();
      form.append("file", { uri: file.uri, name: file.name || "input.mp4", type: file.mimeType || "application/octet-stream" });
      form.append("engine", useAI ? "demucs" : "ffmpeg");

      if (useAI) {
        form.append("model", model || "htdemucs");
      } else {
        form.append("keepBass", String(keepBass));
        form.append("aggression", String(aggression || "200"));
        form.append("bassCut", String(bassCut || "90"));
      }

      const resp = await fetch(uploadUrl, { method: "POST", body: form });
      let json;
      try {
        json = await resp.json();
      } catch {
        throw new Error(`Respuesta no válida del servidor (${resp.status})`);
      }
      if (!resp.ok || !json?.ok) throw new Error(json?.error || `Error ${resp.status}`);

      setProgress("Descargando…");
      const url = json.downloadUrl;
      if (!url) throw new Error("No se recibió downloadUrl");

      const outName = decodeURIComponent(url.split("/").pop() || "output.wav");
      const dest = FileSystem.documentDirectory + outName;

      const dl = await FileSystem.downloadAsync(url, dest);
      setSavedPath(dl.uri);
      setProgress("Listo");
      Alert.alert("Guardado", dl.uri);
    } catch (e) {
      Alert.alert("Error", String(e.message || e));
    } finally {
      setProcessing(false);
    }
  }, [file, useAI, model, keepBass, aggression, bassCut, normalizedBase]);

  const shareOut = useCallback(async () => {
    if (!savedPath) return;
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(savedPath);
    else Alert.alert("Archivo", savedPath);
  }, [savedPath]);

  return (
    <View style={s.c}>
      <Text style={s.h1}>Vocal Remover (Servidor)</Text>

      {/* Campo para editar la IP/URL del servidor */}
      <Text style={s.label}>Servidor (IP/URL)</Text>
      <TextInput
        style={s.input}
        value={server}
        onChangeText={setServer}
        onEndEditing={(e) => persistServer(e.nativeEvent.text)}
        editable={!processing}
        placeholder="http://192.168.50.111:3000"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={s.hintSmall}>Ejemplos: 10.0.2.2:3000 (emulador Android), 192.168.x.x:3000 (teléfono real)</Text>

      <TouchableOpacity style={s.btn} onPress={pickFile} disabled={processing}>
        <Text style={s.bt}>{file ? "Elegir otro archivo" : "Elegir archivo"}</Text>
      </TouchableOpacity>
      {file && <Text style={s.small}>Seleccionado: {file.name}</Text>}

      <View style={s.row}>
        <Text style={s.small}>Usar IA (Demucs)</Text>
        <Switch value={useAI} onValueChange={setUseAI} disabled={processing}/>
      </View>

      {useAI ? (
        <>
          <TextInput
            style={s.input}
            value={model}
            onChangeText={setModel}
            editable={!processing}
            placeholder="Modelo Demucs (htdemucs, mdx_extra, mdx_extra_q...)"
            autoCapitalize="none"
          />
        </>
      ) : (
        <>
          <View style={s.row}>
            <Text style={s.small}>Keep Bass</Text>
            <Switch value={keepBass} onValueChange={setKeepBass} disabled={processing}/>
          </View>

          <TextInput
            style={s.input}
            keyboardType="numeric"
            value={aggression}
            onChangeText={setAggression}
            editable={!processing}
            placeholder="Aggression (Hz, 180–220)"
          />

          <TextInput
            style={s.input}
            keyboardType="numeric"
            value={bassCut}
            onChangeText={setBassCut}
            editable={!processing}
            placeholder="bassCut (Hz, 80–100)"
          />
        </>
      )}

      <TouchableOpacity style={[s.btn, processing && s.dis]} onPress={run} disabled={processing}>
        {processing ? <ActivityIndicator/> : <Text style={s.bt}>Procesar</Text>}
      </TouchableOpacity>

      {!!progress && <Text style={s.small}>{progress}</Text>}
      {savedPath && (
        <>
          <Text style={s.small}>Guardado: {savedPath}</Text>
          <TouchableOpacity style={s.btn} onPress={shareOut}><Text style={s.bt}>Compartir / Abrir</Text></TouchableOpacity>
        </>
      )}
      <Text style={s.hint}>
        Asegúrate de que el servidor esté corriendo y que la URL sea accesible desde tu dispositivo.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  c:{flex:1,padding:16,backgroundColor:"#0b1020"},
  h1:{fontSize:22,fontWeight:"700",color:"#fff",marginBottom:12},
  label:{color:"#c5c9d3", marginTop:4},
  btn:{backgroundColor:"#5865f2",paddingVertical:12,borderRadius:12,alignItems:"center",marginVertical:8},
  dis:{opacity:0.6},
  bt:{color:"#fff",fontWeight:"600"},
  small:{color:"#c5c9d3",marginTop:8},
  row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginVertical:8},
  input:{backgroundColor:"#0e1430",color:"#fff",borderRadius:8,padding:10,borderWidth:1,borderColor:"#2a335a",marginVertical:8},
  hint:{color:"#9aa4c7",textAlign:"center",marginTop:12},
  hintSmall:{color:"#9aa4c7",marginBottom:4}
});
