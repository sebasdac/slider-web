import * as Print from 'expo-print';

// Solo escapamos texto visible (NO las data URIs)
function esc(s = '') {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildHtml({
  title,
  date,
  items,
  copies,
  backgroundDataUri, // data URI del fondo
  backgroundImage,   // URL (opcional)
  logoDataUri,       // data URI del logo
  logoUrl,           // URL (opcional)
  footerNote,
}) {
  console.log('buildHtml called with background:', backgroundDataUri ? 'YES' : 'NO');
  console.log('buildHtml called with logo:', logoDataUri ? 'YES' : 'NO');
  
  const columns = 3;

  const itemsHtml = items.map(it => `
    <div class="item">
      <div class="label">${esc(it.label)}</div>
      ${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}
    </div>
  `).join('\n');

  const bgSrc = backgroundDataUri || backgroundImage || '';
  const logoSrc = logoDataUri || logoUrl || '';

  console.log('Background source set:', bgSrc ? 'YES' : 'NO');
  console.log('Logo source set:', logoSrc ? 'YES' : 'NO');

  const cardHtml = `
    <div class="card">
      <!-- Sección izquierda: Título, fecha y logo -->
      <div class="left-section">
        <div class="header-content">
          <div class="title-area">
            <div class="main-title">${esc(title || 'PROGRAMA')}</div>
            <div class="date-text">${esc(date || '')}</div>
          </div>
          ${logoSrc ? `<div class="logo-container"><img class="logo" src="${logoSrc}" alt="Logo" /></div>` : ''}
        </div>
        
        <!-- Lista de elementos del programa -->
        <div class="program-items">
          ${itemsHtml}
        </div>
      </div>

              <!-- Sección derecha: Imagen de fondo con versículo -->
      <div class="right-section" ${bgSrc ? `style="background-image: url('${bgSrc}'); background-size: cover; background-position: center; background-repeat: no-repeat;"` : ''}>
        ${!bgSrc ? '<div class="bg-fallback"></div>' : ''}
        
        <!-- Logo en esquina superior izquierda de la imagen -->
        ${logoSrc ? `<div class="image-logo-container"><img class="image-logo" src="${logoSrc}" alt="Logo" /></div>` : ''}
        
        <!-- Sidebar vertical con PROGRAMA -->
        <div class="sidebar-vertical">
          <div class="sidebar-text">PROGRAMA</div>
          ${footerNote ? `<div class="sidebar-footer">${esc(footerNote)}</div>` : ''}
        </div>
      </div>
    </div>
  `;

  const repeated = new Array(columns).fill(cardHtml).join('\n');

  return `
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700;900&display=swap');
        @import url('https://fonts.googleapis.com/css2?family=Safira+March&display=swap');
        
        * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
          box-sizing: border-box;
        }
        @page { 
          size: Letter landscape; 
          margin: 0.25in; 
        }
        html, body { 
          margin: 0; 
          padding: 0; 
          height: 100%;
          width: 100%;
        }
        body {
          font-family: 'Playfair Display', serif;
        }
        .wrap { 
          display: grid; 
          grid-template-columns: repeat(${columns}, 1fr); 
          column-gap: 0.3in; 
          width: 100%; 
          height: 100vh; 
          padding: 0;
        }
        .card { 
          position: relative; 
          height: 100%; 
          display: flex;
          overflow: hidden; 
          background: #fff;
          border: 1px solid #ddd;
        }
        
        /* Sección izquierda - Programa */
        .left-section {
          width: 58%;
          background: #fff;
          padding: 0.25in;
          padding-right: 0.15in;
          display: flex;
          flex-direction: column;
        }
        
        .header-content {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 0.3in;
        }
        
        .title-area {
          flex-grow: 1;
        }
        
        .main-title {
          font-size: 18pt;
          font-weight: 700;
          color: #333;
          letter-spacing: 0.8px;
          line-height: 1.2;
          margin-bottom: 0.05in;
          text-transform: uppercase;
        }
        
        .date-text {
          font-size: 10pt;
          color: #666;
          font-weight: normal;
          font-family: 'Safira March', cursive;
        }
        
        .logo-container {
          margin-left: 0.2in;
          background: #333;
          border-radius: 4px;
          padding: 0.08in;
          width: 0.5in;
          height: 0.5in;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        
        .logo {
          width: 0.35in;
          height: 0.35in;
          object-fit: contain;
          filter: invert(1);
        }
        
        .program-items {
          display: flex;
          flex-direction: column;
          gap: 0;
          flex-grow: 1;
          overflow: hidden;
        }
        
        /* Ajuste automático cuando hay muchos items */
        .program-items:has(.item:nth-child(7)) {
          font-size: 0.9em;
        }
        
        .program-items:has(.item:nth-child(9)) {
          font-size: 0.8em;
        }
        
        .program-items:has(.item:nth-child(11)) {
          font-size: 0.75em;
        }
        
        .program-items:has(.item:nth-child(13)) {
          font-size: 0.7em;
        }
        
        .program-items:has(.item:nth-child(15)) {
          font-size: 0.65em;
        }
        
        .item {
          border-bottom: 1px solid #ddd;
          padding: 0.08in 0;
          min-height: fit-content;
          flex-shrink: 1;
        }
        
        .item:last-child {
          border-bottom: none;
        }
        
        /* Reducir padding cuando hay muchos items */
        .program-items:has(.item:nth-child(9)) .item {
          padding: 0.06in 0;
        }
        
        .program-items:has(.item:nth-child(13)) .item {
          padding: 0.04in 0;
        }
        
        .program-items:has(.item:nth-child(15)) .item {
          padding: 0.03in 0;
        }
        
        .label {
          background: #000;
          color: #fff;
          font-weight: bold;
          font-size: 1em;
          padding: 0.08in 0.12in;
          display: inline-block;
          max-width: 85%;
          text-transform: uppercase;
          letter-spacing: 0.3px;
          line-height: 1.2;
        }
        
        .note {
          color: #666;
          font-size: 0.85em;
          margin-top: 0.03in;
          margin-left: 0.02in;
          font-style: italic;
          line-height: 1.3;
        }
        
        /* Ajustes adicionales para muchos items */
        .program-items:has(.item:nth-child(9)) .label {
          padding: 0.06in 0.1in;
        }
        
        .program-items:has(.item:nth-child(13)) .label {
          padding: 0.04in 0.08in;
        }
        
        .program-items:has(.item:nth-child(15)) .label {
          padding: 0.03in 0.06in;
        }
        
        .program-items:has(.item:nth-child(9)) .note {
          margin-top: 0.02in;
        }
        
        .program-items:has(.item:nth-child(13)) .note {
          margin-top: 0.015in;
        }
        
        .program-items:has(.item:nth-child(15)) .note {
          margin-top: 0.01in;
        }
        
        /* Sección derecha - Imagen */
        .right-section {
          width: 42%;
          position: relative;
          background: #f5f5f5;
        }
        
        .bg-fallback {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" style="stop-color:%23ff7f50;stop-opacity:1" /><stop offset="50%" style="stop-color:%23ff6347;stop-opacity:1" /><stop offset="100%" style="stop-color:%234169e1;stop-opacity:1" /></linearGradient></defs><rect width="100" height="100" fill="url(%23sky)"/><polygon points="40,60 42,75 38,75" fill="%23000"/><polygon points="50,55 52,70 48,70" fill="%23000"/><polygon points="35,65 55,45 55,50 40,65" fill="%23000"/><polygon points="45,50 65,30 65,35 50,50" fill="%23000"/></svg>') center/cover;
          z-index: 1;
        }
        
        /* Logo transparente en la sección de imagen */
        .image-logo-container {
          position: absolute;
          top: 0.1in;
          left: 0.1in;
          width: 0.6in;
          height: 0.6in;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 3;
        }
        
        .image-logo {
          width: 0.5in;
          height: 0.5in;
          object-fit: contain;
          opacity: 0.9;
        }
        
        .sidebar-vertical {
          position: absolute;
          left: 0;
          bottom: 0;
          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: row;
          align-items: flex-end;
          justify-content: flex-start;
          padding: 0.25in;
          z-index: 2;
        }
        
        .sidebar-text {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          color: #fff;
          font-weight: bold;
          font-size: 22pt;
          letter-spacing: 4px;
          text-align: center;
          text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
          font-family: 'Playfair Display', serif;
          margin-right: 0.2in;
        }
        
        .sidebar-footer {
          writing-mode: vertical-rl;
          transform: rotate(180deg);
          color: #fff;
          font-size: 9pt;
          text-align: left;
          line-height: 1.4;
          text-shadow: 1px 1px 2px rgba(0,0,0,0.8);
          font-family: 'Safira March', cursive;
          flex-grow: 1;
        }
        
        /* Forzar que las imágenes se muestren correctamente */
        img {
          max-width: none;
          max-height: none;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        
        /* Asegurar que las imágenes no se rompan al imprimir */
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="wrap">
        ${repeated}
      </div>
    </body>
  </html>
  `;
}

export async function createProgramPdf(opts) {
  console.log('createProgramPdf called with options:', {
    hasBackground: !!opts.backgroundDataUri,
    hasLogo: !!opts.logoDataUri,
    title: opts.title,
    itemsCount: opts.items?.length || 0
  });
  
  const html = buildHtml(opts || {});
  
  // Log a portion of the HTML to verify image sources are included
  if (opts.backgroundDataUri) {
    const bgIndex = html.indexOf('src="data:image');
    console.log('Background image found in HTML:', bgIndex > -1 ? 'YES' : 'NO');
    if (bgIndex > -1) {
      console.log('Background src preview:', html.substring(bgIndex, bgIndex + 50));
    }
  }
  
  try {
    const { uri } = await Print.printToFileAsync({ 
      html,
      width: 792,  // Letter width in points (landscape)
      height: 612, // Letter height in points (landscape)
      // Agregar opciones adicionales para mejor manejo de imágenes
      base64: false,
      useMarkupHeight: true,
    });
    console.log('PDF created successfully:', uri);
    return uri;
  } catch (error) {
    console.error('Error creating PDF:', error);
    throw error;
  }
}