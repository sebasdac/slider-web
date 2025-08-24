import React from 'react';
import { SafeAreaView, Text } from 'react-native';

export default function SettingsScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0b0b0c', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: 'white', fontSize: 20, fontWeight: '700' }}>Settings</Text>
      <Text style={{ color: '#aaa', marginTop: 8 }}>App preferences will live here</Text>
    </SafeAreaView>
  );
}
