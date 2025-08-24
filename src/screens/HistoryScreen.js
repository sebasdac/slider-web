import React from 'react';
import { SafeAreaView, Text } from 'react-native';

export default function HistoryScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0b0b0c', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: 'white', fontSize: 20, fontWeight: '700' }}>History</Text>
      <Text style={{ color: '#aaa', marginTop: 8 }}>Coming soon: saved lyrics & recent PPTs</Text>
    </SafeAreaView>
  );
}
