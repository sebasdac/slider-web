import React from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, Modal } from 'react-native';
import { WebView } from 'react-native-webview';

const injectedJS = `
  (function(){
    function pickBestFromSelectors(){
      var sels = [
        "div.cnt-letra","div.letra","div.lyric","div.letra-cnt","div.lyric-content","div.cnt-lyric",
        "article.cnt-letra","article.letra","article.lyric",
        "[class*='letra']","[class*='lyric']"
      ];
      var bestText = "";
      var bestScore = 0;
      for (var i=0;i<sels.length;i++){
        try {
          var el = document.querySelector(sels[i]);
          if (!el) continue;
          var t = (el.innerText || "").trim();
          if (!t) continue;
          var score = (t.match(/\\n/g)||[]).length + t.length/200;
          if (score > bestScore) { bestScore = score; bestText = t; }
        } catch(e){}
      }
      return bestText;
    }
    function blockAfterLyricsHeader(){
      var heads = Array.from(document.querySelectorAll("h1,h2,h3"));
      var h = heads.find(function(n){ return /^\\s*Lyrics\\s*$/i.test(n.innerText || ""); });
      if (!h) return "";
      var s = "";
      var node = h.nextElementSibling;
      var guard = 0;
      while(node && guard++ < 40){
        if (/^(H1|H2|H3|FOOTER|SECTION)$/i.test(node.tagName)) break;
        s += "\\n" + (node.innerText || "");
        node = node.nextElementSibling;
      }
      return s.trim();
    }
    function send(text){
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
        ok: true,
        text: text,
        title: document.title || "",
        url: location.href
      }));
    }
    function run(){
      var text = pickBestFromSelectors();
      if (!text){ text = blockAfterLyricsHeader(); }
      if (!text){ text = (document.body && document.body.innerText) ? document.body.innerText : ""; }
      send(text);
    }
    if (document.readyState === "complete" || document.readyState === "interactive"){
      setTimeout(run, 600);
    } else {
      document.addEventListener("DOMContentLoaded", function(){ setTimeout(run, 600); });
    }
  })();
`;

export default function WebExtractorModal({ visible, url, onClose, onResult }) {
  const handleMessage = (e) => {
    try {
      const data = JSON.parse(e.nativeEvent.data || '{}');
      if (!data || !data.ok) throw new Error('no data');
      onResult?.(data); // { text, title, url }
    } catch (err) {
      onClose?.();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: 'white', fontWeight: '700', fontSize: 16 }}>Extractor</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: '#38bdf8', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
        <WebView
          source={{ uri: url }}
          injectedJavaScript={injectedJS}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          allowsInlineMediaPlayback
          setSupportMultipleWindows={false}
          originWhitelist={['*']}
          style={{ flex: 1 }}
        />
        <View style={{ padding: 12, backgroundColor: '#111' }}>
          <Text style={{ color: '#bbb', fontSize: 12 }}>
            If the page updates after load, refresh inside the extractor and it will resend the lyrics.
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
