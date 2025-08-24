import PptxGenJS from 'pptxgenjs';
import * as FileSystem from 'expo-file-system';

export async function createLyricsPpt({ title, lines, linesPerSlide = 7, fontSize = 44 }) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  // Title slide
  const titleSlide = pptx.addSlide();
  titleSlide.background = { color: '000000' };
  titleSlide.addText(title || 'Song Lyrics', {
    x: 0.5,
    y: 2.4,
    w: 9,
    h: 2,
    fontSize: 48,
    bold: true,
    color: 'FFFFFF',
    align: 'center',
  });

  const SLIDE_W = 10;
  const SLIDE_H = 5.625;
  const MARGIN_X = 0.5;
  const TEXT_W = SLIDE_W - MARGIN_X * 2; // 9
  const TEXT_H = 4.0;
  const TEXT_Y = (SLIDE_H - TEXT_H) / 2; // centered
  const FOOTER_Y = SLIDE_H - 0.5;

  const nPer = Math.max(1, parseInt(String(linesPerSlide), 10) || 7);
  const font = Math.max(18, parseInt(String(fontSize), 10) || 44);

  for (let i = 0; i < lines.length; i += nPer) {
    const chunk = lines.slice(i, i + nPer);

    const slide = pptx.addSlide();
    slide.background = { color: '000000' };

    slide.addText(chunk.join('\n'), {
      x: MARGIN_X,
      y: TEXT_Y,
      w: TEXT_W,
      h: TEXT_H,
      fontSize: font,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
      lineSpacingMultiple: 1.15,
      shadow: { type: 'outer', color: '000000', blur: 4, offset: 1, angle: 45, opacity: 0.6 },
    });

    slide.addText(`${Math.floor(i / nPer) + 1}`, {
      x: SLIDE_W - 1.1,
      y: FOOTER_Y,
      w: 0.6,
      h: 0.3,
      fontSize: 14,
      color: 'BBBBBB',
      align: 'right',
    });
  }

  const b64 = await pptx.write('base64');
  const filename = `lyrics_${Date.now()}.pptx`;
  const uri = FileSystem.documentDirectory + filename;
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return uri; // caller may share it
}
