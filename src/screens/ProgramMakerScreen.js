import React, { useState } from 'react';
import {
  SafeAreaView, ScrollView, Text, TextInput, View,
  TouchableOpacity, Alert, ActivityIndicator, Image
} from 'react-native';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { createProgramPdf } from '../lib/programPdf';

export default function ProgramMakerScreen() {
  const [title, setTitle] = useState('PROGRAMA');
  const [dateStr, setDateStr] = useState(new Date().toLocaleDateString('es-ES'));
  const [copies, setCopies] = useState('4');
  const [footerNote, setFooterNote] = useState('"Todo lo que respira alabe a Jehová." Salmo 150:6');

  // Imágenes elegidas del teléfono (como data URI ya convertidas)
  const [bgDataUri, setBgDataUri] = useState(null);
  const [logoDataUri, setLogoDataUri] = useState(null);

  const [items, setItems] = useState([
    { label: 'Bienvenida', note: '' },
    { label: 'Oración', note: '' },
    { label: 'Dulce comunión', note: 'Canto' },
    { label: 'Ven amigo al dulce Jesús', note: 'Canto' },
    { label: 'Refrigerio', note: '' },
    { label: 'Junto a tus pies', note: 'Canto' },
    { label: 'Mensaje', note: 'Isaac Rivera' },
    { label: 'Anuncios y ofrendas', note: '' },
  ]);

  const addItem = () => setItems((p) => [...p, { label: '', note: '' }]);
  const updateItem = (i, k, v) => setItems((p) => p.map((it, idx) => (idx === i ? { ...it, [k]: v } : it)));
  const removeItem = (i) => setItems((p) => p.filter((_, idx) => idx !== i));

  const [busy, setBusy] = useState(false);

  // ---- ELEGIR Y CONVERTIR IMAGEN A FORMATO COMPATIBLE PDF ----
  async function pickImageAsDataUri({ aspect, forLogo = false }) {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permiso requerido', 'Concede acceso a tus fotos para elegir una imagen.');
        return null;
      }

      const res = await ImagePicker.launchImageLibraryAsync({ 
        mediaTypes: 'Images', // Versión más simple y compatible
        allowsEditing: true,
        aspect,
        quality: 1,
      });
      
      if (res.canceled || !res.assets?.[0]) return null;

      const asset = res.assets[0];
      console.log('Original image URI:', asset.uri);
      
      // Convertimos para evitar HEIC / formatos raros:
      // - Fondo: JPEG (más liviano) ancho aprox 1200 (reducido para mejor rendimiento)
      // - Logo: PNG (soporta transparencia) ancho aprox 600
      const manip = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: forLogo ? 600 : 800 } }],
        {
          compress: forLogo ? 0.8 : 0.9, // Menos compresión para fondo
          format: ImageManipulator.SaveFormat.PNG, // Cambiar a PNG para ambos
          base64: true,
        }
      );
      
      if (!manip.base64) {
        console.error('No se pudo convertir la imagen a base64');
        return null;
      }

      const mime = forLogo ? 'image/png' : 'image/jpeg';
      const dataUri = `data:${mime};base64,${manip.base64}`;
      
      console.log('Data URI created, length:', dataUri.length);
      console.log('Data URI prefix:', dataUri.substring(0, 50));
      
      return dataUri;
    } catch (error) {
      console.error('Error processing image:', error);
      Alert.alert('Error', 'No se pudo procesar la imagen: ' + error.message);
      return null;
    }
  }

  const pickBackground = async () => {
    const dataUri = await pickImageAsDataUri({ aspect: [9, 16], forLogo: false });
    if (dataUri) {
      console.log('Background image set');
      setBgDataUri(dataUri);
    }
  };
  
  const pickLogo = async () => {
    const dataUri = await pickImageAsDataUri({ aspect: [1, 1], forLogo: true });
    if (dataUri) {
      console.log('Logo image set');
      setLogoDataUri(dataUri);
    }
  };

  // ---- GENERAR PDF ----
  const onGenerate = async () => {
    try {
      setBusy(true);
      const clean = items
        .map((it) => ({ label: (it.label || '').trim(), note: (it.note || '').trim() }))
        .filter((it) => it.label.length > 0);

      if (clean.length === 0) {
        Alert.alert('Faltan ítems', 'Agrega al menos un renglón para el programa.');
        return;
      }
      if (!bgDataUri) {
        Alert.alert('Falta la imagen de fondo', 'Elige una imagen de fondo desde tu teléfono.');
        return;
      }

      console.log('Generating PDF with background:', bgDataUri ? 'YES' : 'NO');
      console.log('Generating PDF with logo:', logoDataUri ? 'YES' : 'NO');

      const uri = await createProgramPdf({
        title: title.trim() || 'PROGRAMA',
        date: dateStr.trim(),
        items: clean,
        copies: Math.max(1, Math.min(6, parseInt(copies || '4', 10))),
        backgroundDataUri: bgDataUri,        // <- fondo desde teléfono (JPEG)
        logoDataUri: logoDataUri || null,    // <- logo desde teléfono (PNG, opcional)
        footerNote: footerNote.trim(),
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri);
      } else {
        Alert.alert('PDF creado', `Guardado en: ${uri}`);
      }
    } catch (e) {
      console.error('PDF generation error:', e);
      Alert.alert('No se pudo crear el PDF', String(e?.message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0b0b0c' }}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Text style={{ color: 'white', fontSize: 22, fontWeight: '800', marginBottom: 8 }}>Program Maker</Text>

        <Label>Título superior</Label>
        <Input value={title} onChangeText={setTitle} placeholder="PROGRAMA / PROGRAMA DOMINGO" />

        <Label>Fecha</Label>
        <Input value={dateStr} onChangeText={setDateStr} placeholder="20/08/2025" />

        {/* Fondo desde teléfono */}
        <Label style={{ marginTop: 12 }}>Imagen de fondo (desde tu teléfono)</Label>
        <Row>
          <BtnSmall onPress={pickBackground} text="Elegir fondo" />
          {bgDataUri && (
            <TouchableOpacity onPress={() => setBgDataUri(null)} style={{ marginLeft: 8 }}>
              <Text style={{ color: '#ef4444', fontWeight: '700' }}>Quitar</Text>
            </TouchableOpacity>
          )}
        </Row>
        {bgDataUri && (
          <Image
            source={{ uri: bgDataUri }}
            style={{ height: 140, borderRadius: 12, marginTop: 8, borderWidth: 1, borderColor: '#2a2a2e' }}
            resizeMode="cover"
          />
        )}

        {/* Logo opcional */}
        <Label style={{ marginTop: 12 }}>Logo (opcional, desde tu teléfono)</Label>
        <Row>
          <BtnSmall onPress={pickLogo} text="Elegir logo" />
          {logoDataUri && (
            <TouchableOpacity onPress={() => setLogoDataUri(null)} style={{ marginLeft: 8 }}>
              <Text style={{ color: '#ef4444', fontWeight: '700' }}>Quitar</Text>
            </TouchableOpacity>
          )}
        </Row>
        {logoDataUri && (
          <Image
            source={{ uri: logoDataUri }}
            style={{ height: 60, width: 60, borderRadius: 8, marginTop: 8, borderWidth: 1, borderColor: '#2a2a2e' }}
            resizeMode="contain"
          />
        )}

        <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Label>Copias por página</Label>
            <Input value={copies} onChangeText={setCopies} keyboardType="number-pad" placeholder="4" />
          </View>
        </View>

        <Label style={{ marginTop: 16 }}>Frase/verso (vertical, opcional)</Label>
        <Input value={footerNote} onChangeText={setFooterNote} placeholder="Texto vertical al pie..." />

        <Text style={{ color: '#aaa', marginTop: 18, marginBottom: 6, fontWeight: '700' }}>Ítems del programa</Text>
        {items.map((it, idx) => (
          <View key={idx} style={{ borderWidth: 1, borderColor: '#2a2a2e', borderRadius: 12, padding: 10, marginBottom: 10, backgroundColor: '#141417' }}>
            <Label>Texto</Label>
            <Input value={it.label} onChangeText={(v) => updateItem(idx, 'label', v)} placeholder="Bienvenida / Oración / Mensaje..." />
            <Label>Nota (opcional)</Label>
            <Input value={it.note} onChangeText={(v) => updateItem(idx, 'note', v)} placeholder="Canto / Nombre del orador..." />
            <Row>
              <BtnSmall onPress={() => removeItem(idx)} text="Eliminar" tone="danger" />
            </Row>
          </View>
        ))}

        <Btn onPress={addItem} text="+ Agregar ítem" tone="neutral" />

        <Btn onPress={onGenerate} text={busy ? 'Generando...' : 'Crear PDF'} tone="primary" disabled={busy}>
          {busy && <ActivityIndicator color="#000" style={{ marginLeft: 8 }} />}
        </Btn>
      </ScrollView>
    </SafeAreaView>
  );
}

/* --- UI helpers --- */
const Label = ({ children, style }) => (
  <Text style={[{ color: '#aaa', marginTop: 10 }, style]}>{children}</Text>
);
const Input = (props) => (
  <TextInput
    {...props}
    placeholderTextColor="#777"
    style={{
      backgroundColor: '#141417',
      color: 'white',
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginTop: 6,
      borderWidth: 1,
      borderColor: '#2a2a2e',
    }}
  />
);
const Row = ({ children }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>{children}</View>
);
const Btn = ({ onPress, text, tone='primary', disabled, children }) => {
  const bg = tone === 'primary' ? '#22c55e' : tone === 'neutral' ? '#374151' : '#ef4444';
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={{ marginTop: 14, backgroundColor: bg, borderRadius: 12, paddingVertical: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }}>
      <Text style={{ color: '#0b0b0c', fontWeight: '700', fontSize: 16 }}>{text}</Text>
      {children}
    </TouchableOpacity>
  );
};
const BtnSmall = ({ onPress, text, tone='neutral' }) => {
  const bg = tone === 'danger' ? '#ef4444' : '#374151';
  return (
    <TouchableOpacity onPress={onPress} style={{ marginTop: 10, backgroundColor: bg, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 }}>
      <Text style={{ color: 'white', fontWeight: '700' }}>{text}</Text>
    </TouchableOpacity>
  );
};