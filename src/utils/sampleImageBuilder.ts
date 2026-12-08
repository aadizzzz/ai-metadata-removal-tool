const textEncoder = new TextEncoder();

// CRC32 for PNG sample chunk generation
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function buildPngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)), false);
  return chunk;
}

function buildJpegSegment(markerSecondByte: number, payload: Uint8Array): Uint8Array {
  const len = payload.length + 2;
  const out = new Uint8Array(4 + payload.length);
  out[0] = 0xff;
  out[1] = markerSecondByte;
  out[2] = (len >> 8) & 0xff;
  out[3] = len & 0xff;
  out.set(payload, 4);
  return out;
}

// Build a valid Little-Endian TIFF EXIF block with IFD0 + ExifIFD + optional GPS IFD
interface SampleExifSpec {
  make: string;
  model: string;
  software: string;
  artist?: string;
  copyright?: string;
  lensModel: string;
  dateTaken: string;
  exposureNum: number;
  exposureDen: number;
  fNumberNum: number;
  fNumberDen: number;
  iso: number;
  focalNum: number;
  focalDen: number;
  includeGps?: boolean;
}

function buildTiffExif(spec: SampleExifSpec): Uint8Array {
  // Allocate generous buffer and write structured TIFF
  const buf = new Uint8Array(2048);
  const view = new DataView(buf.buffer);

  // Header: "II", 42, IFD0 offset = 8
  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  type Entry = { tag: number; type: number; count: number; raw?: Uint8Array; inlineVal?: number };
  const ifd0Entries: Entry[] = [
    { tag: 0x010f, type: 2, count: spec.make.length + 1, raw: textEncoder.encode(spec.make + '\0') },
    { tag: 0x0110, type: 2, count: spec.model.length + 1, raw: textEncoder.encode(spec.model + '\0') },
    { tag: 0x0112, type: 3, count: 1, inlineVal: 1 }, // Orientation Normal
    { tag: 0x0131, type: 2, count: spec.software.length + 1, raw: textEncoder.encode(spec.software + '\0') },
  ];
  if (spec.artist) {
    ifd0Entries.push({ tag: 0x013b, type: 2, count: spec.artist.length + 1, raw: textEncoder.encode(spec.artist + '\0') });
  }
  if (spec.copyright) {
    ifd0Entries.push({
      tag: 0x8298,
      type: 2,
      count: spec.copyright.length + 1,
      raw: textEncoder.encode(spec.copyright + '\0'),
    });
  }
  // ExifIFD pointer placeholder
  const exifPtrEntry: Entry = { tag: 0x8769, type: 4, count: 1, inlineVal: 0 };
  ifd0Entries.push(exifPtrEntry);

  let gpsPtrEntry: Entry | null = null;
  if (spec.includeGps) {
    gpsPtrEntry = { tag: 0x8825, type: 4, count: 1, inlineVal: 0 };
    ifd0Entries.push(gpsPtrEntry);
  }

  const ratBytes = (num: number, den: number) => {
    const b = new Uint8Array(8);
    const v = new DataView(b.buffer);
    v.setUint32(0, num, true);
    v.setUint32(4, den, true);
    return b;
  };

  const exifEntries: Entry[] = [
    { tag: 0x829a, type: 5, count: 1, raw: ratBytes(spec.exposureNum, spec.exposureDen) },
    { tag: 0x829d, type: 5, count: 1, raw: ratBytes(spec.fNumberNum, spec.fNumberDen) },
    { tag: 0x8827, type: 3, count: 1, inlineVal: spec.iso },
    { tag: 0x9003, type: 2, count: spec.dateTaken.length + 1, raw: textEncoder.encode(spec.dateTaken + '\0') },
    { tag: 0x920a, type: 5, count: 1, raw: ratBytes(spec.focalNum, spec.focalDen) },
    { tag: 0xa001, type: 3, count: 1, inlineVal: 1 }, // sRGB
    { tag: 0xa434, type: 2, count: spec.lensModel.length + 1, raw: textEncoder.encode(spec.lensModel + '\0') },
  ];

  let cursor = 8;

  function writeIfd(entries: Entry[]): number {
    const start = cursor;
    view.setUint16(cursor, entries.length, true);
    cursor += 2;
    const tableStart = cursor;
    cursor += entries.length * 12 + 4; // entries + next IFD offset (0)
    // Align to even boundary
    if (cursor % 2 !== 0) cursor++;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const pos = tableStart + i * 12;
      view.setUint16(pos, e.tag, true);
      view.setUint16(pos + 2, e.type, true);
      view.setUint32(pos + 4, e.count, true);
      if (e.raw) {
        if (e.raw.length <= 4) {
          buf.set(e.raw, pos + 8);
        } else {
          view.setUint32(pos + 8, cursor, true);
          buf.set(e.raw, cursor);
          cursor += e.raw.length;
          if (cursor % 2 !== 0) cursor++;
        }
      } else {
        view.setUint32(pos + 8, e.inlineVal ?? 0, true);
      }
    }
    return start;
  }

  const ifd0Start = writeIfd(ifd0Entries);
  const exifStart = writeIfd(exifEntries);

  // Patch ExifIFD pointer inside IFD0
  const exifIdx = ifd0Entries.indexOf(exifPtrEntry);
  view.setUint32(ifd0Start + 2 + exifIdx * 12 + 8, exifStart, true);

  if (spec.includeGps && gpsPtrEntry) {
    const gpsEntries: Entry[] = [
      { tag: 0x0001, type: 2, count: 2, raw: textEncoder.encode('N\0') },
      { tag: 0x0003, type: 2, count: 2, raw: textEncoder.encode('W\0') },
    ];
    const gpsStart = writeIfd(gpsEntries);
    const gpsIdx = ifd0Entries.indexOf(gpsPtrEntry);
    view.setUint32(ifd0Start + 2 + gpsIdx * 12 + 8, gpsStart, true);
  }

  return buf.subarray(0, cursor);
}

// Render image from URL (with graceful photographic fallback) to base JPEG or PNG bytes
async function renderBaseImageBytes(
  imageUrl: string,
  mime: 'image/jpeg' | 'image/png',
  fallbackPalette: [string, string, string]
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext('2d')!;

  let loaded = false;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => reject(new Error('timeout')), 3500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('load failed'));
      };
      el.src = imageUrl;
    });
    // Cover crop onto 1200x800
    const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    loaded = true;
  } catch {
    loaded = false;
  }

  if (!loaded) {
    // Rich photographic twilight fallback so offline/sandboxed demos still look crisp
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, fallbackPalette[0]);
    grad.addColorStop(0.55, fallbackPalette[1]);
    grad.addColorStop(1, fallbackPalette[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle bokeh / horizon glow
    const sun = ctx.createRadialGradient(840, 320, 20, 840, 320, 420);
    sun.addColorStop(0, 'rgba(255,244,214,0.65)');
    sun.addColorStop(0.4, 'rgba(251,146,60,0.22)');
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b!), mime, mime === 'image/jpeg' ? 0.92 : undefined);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function injectJpegSegments(baseJpeg: Uint8Array, extraSegments: Uint8Array[]): Uint8Array {
  // Insert right after SOI (FF D8) and APP0 (if present)
  let insertPos = 2;
  if (baseJpeg[2] === 0xff && baseJpeg[3] === 0xe0) {
    const app0Len = (baseJpeg[4] << 8) | baseJpeg[5];
    insertPos = 4 + app0Len;
  }
  return concatBytes([baseJpeg.subarray(0, insertPos), ...extraSegments, baseJpeg.subarray(insertPos)]);
}

function injectPngChunks(basePng: Uint8Array, extraChunks: Uint8Array[]): Uint8Array {
  // Insert right after IHDR chunk (offset 8 + 12 + 13 = 33)
  const view = new DataView(basePng.buffer, basePng.byteOffset, basePng.byteLength);
  const ihdrDataLen = view.getUint32(8, false);
  const insertPos = 8 + 12 + ihdrDataLen;
  return concatBytes([basePng.subarray(0, insertPos), ...extraChunks, basePng.subarray(insertPos)]);
}

export interface SamplePreset {
  id: 'photoshop-gen-fill' | 'pixel-magic-editor' | 'sd-comfyui-png';
  label: string;
  badge: string;
  description: string;
  fileName: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'photoshop-gen-fill',
    label: 'Photoshop Gen Fill',
    badge: 'JPEG · C2PA + IPTC',
    description: 'Sony A7 IV portrait with Adobe C2PA & Generative Fill XMP',
    fileName: 'golden_hour_sony_a7iv_genfill.jpg',
  },
  {
    id: 'pixel-magic-editor',
    label: 'Pixel Magic Editor',
    badge: 'JPEG · Google AI',
    description: 'Pixel 9 Pro sunset with "Made with Google AI" + GPS EXIF',
    fileName: 'pacific_sunset_pixel9_magic.jpg',
  },
  {
    id: 'sd-comfyui-png',
    label: 'AI Upscaled PNG',
    badge: 'PNG · caBX + Prompt',
    description: 'PNG with C2PA caBX, Stable Diffusion prompt & sRGB profile',
    fileName: 'editorial_upscaled_sdxl.png',
  },
];

export async function generateSampleFile(presetId: SamplePreset['id']): Promise<File> {
  if (presetId === 'photoshop-gen-fill') {
    const base = await renderBaseImageBytes(
      'https://images.pexels.com/photos/36123703/pexels-photo-36123703.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200',
      'image/jpeg',
      ['#1E293B', '#B45309', '#F59E0B']
    );

    const tiff = buildTiffExif({
      make: 'SONY',
      model: 'ILCE-7M4',
      software: 'Adobe Photoshop 26.2 (Generative Fill / Firefly)',
      artist: 'Elena Vance',
      copyright: '© 2025 Elena Vance Photography',
      lensModel: 'FE 35mm F1.4 GM',
      dateTaken: '2025:02:14 17:42:18',
      exposureNum: 1,
      exposureDen: 250,
      fNumberNum: 18,
      fNumberDen: 10,
      iso: 100,
      focalNum: 35,
      focalDen: 1,
    });
    const exifSeg = buildJpegSegment(0xe1, concatBytes([textEncoder.encode('Exif\0\0'), tiff]));

    const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
   xmlns:xmp="http://ns.adobe.com/xap/1.0/"
   xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
   xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"
   xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"
   xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:CreatorTool="Adobe Photoshop 26.2 (Adobe Firefly Generative Fill)"
   xmp:Rating="5"
   crs:Version="17.1"
   crs:Exposure2012="+0.35"
   iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia">
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© 2025 Elena Vance Photography</rdf:li></rdf:Alt></dc:rights>
   <xmpMM:History>
    <rdf:Seq>
     <rdf:li stEvt:action="saved" stEvt:softwareAgent="Adobe Lightroom Classic 14.1" stEvt:parameters="Color grade applied"/>
     <rdf:li stEvt:action="edited" stEvt:softwareAgent="Adobe Firefly Generative Fill" stEvt:parameters="Removed background distraction with Generative Fill"/>
    </rdf:Seq>
   </xmpMM:History>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
    const xmpSeg = buildJpegSegment(
      0xe1,
      concatBytes([textEncoder.encode('http://ns.adobe.com/xap/1.0/\0'), textEncoder.encode(xmpXml)])
    );

    // Realistic APP11 JUMBF / C2PA Content Credentials payload
    const c2paPayload = concatBytes([
      new Uint8Array([0x4a, 0x50, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01]),
      textEncoder.encode(
        'jumb....jumd....c2pa.manifest....Adobe Firefly....c2pa.actions....c2pa.edited....compositeWithTrainedAlgorithmicMedia....Content Credentials C2PA Signature Block ' +
          '0'.repeat(4200)
      ),
    ]);
    const c2paSeg = buildJpegSegment(0xeb, c2paPayload);

    const finalBytes = injectJpegSegments(base, [exifSeg, xmpSeg, c2paSeg]);
    const blobPart = new Uint8Array(finalBytes.byteLength);
    blobPart.set(finalBytes);
    return new File([blobPart], 'golden_hour_sony_a7iv_genfill.jpg', { type: 'image/jpeg' });
  }

  if (presetId === 'pixel-magic-editor') {
    const base = await renderBaseImageBytes(
      'https://images.pexels.com/photos/20390932/pexels-photo-20390932.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200',
      'image/jpeg',
      ['#0F172A', '#7C2D12', '#EA580C']
    );

    const tiff = buildTiffExif({
      make: 'Google',
      model: 'Pixel 9 Pro',
      software: 'Google Photos Magic Editor',
      lensModel: 'Pixel 9 Pro back camera 6.9mm f/1.68',
      dateTaken: '2025:01:28 18:19:04',
      exposureNum: 1,
      exposureDen: 1200,
      fNumberNum: 17,
      fNumberDen: 10,
      iso: 45,
      focalNum: 24,
      focalDen: 1,
      includeGps: true,
    });
    const exifSeg = buildJpegSegment(0xe1, concatBytes([textEncoder.encode('Exif\0\0'), tiff]));

    const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
   xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
   xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"
   xmlns:GCamera="http://ns.google.com/photos/1.0/camera/"
   photoshop:Credit="Edited with Google AI"
   GCamera:SpecialTypeID="MAGIC_EDITOR_REIMAGINE"
   iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia"/>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
    const xmpSeg = buildJpegSegment(
      0xe1,
      concatBytes([textEncoder.encode('http://ns.adobe.com/xap/1.0/\0'), textEncoder.encode(xmpXml)])
    );

    const c2paPayload = concatBytes([
      new Uint8Array([0x4a, 0x50, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01]),
      textEncoder.encode(
        'jumb....jumd....c2pa.manifest....Google LLC....Magic Editor....trainedAlgorithmicMedia....' + '1'.repeat(3200)
      ),
    ]);
    const c2paSeg = buildJpegSegment(0xeb, c2paPayload);

    const finalBytes = injectJpegSegments(base, [exifSeg, xmpSeg, c2paSeg]);
    const blobPart = new Uint8Array(finalBytes.byteLength);
    blobPart.set(finalBytes);
    return new File([blobPart], 'pacific_sunset_pixel9_magic.jpg', { type: 'image/jpeg' });
  }

  // SD / ComfyUI Enhanced PNG
  const base = await renderBaseImageBytes(
    'https://images.pexels.com/photos/1437026/pexels-photo-1437026.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200',
    'image/png',
    ['#18181B', '#1D4ED8', '#38BDF8']
  );

  const srgbChunk = buildPngChunk('sRGB', new Uint8Array([0]));
  const tiff = buildTiffExif({
    make: 'FUJIFILM',
    model: 'X-T5',
    software: 'Topaz Photo AI 3.2',
    artist: 'Marcus Chen',
    copyright: '© 2025 Marcus Chen',
    lensModel: 'XF23mmF1.4 R LM WR',
    dateTaken: '2025:02:02 19:08:45',
    exposureNum: 1,
    exposureDen: 125,
    fNumberNum: 20,
    fNumberDen: 10,
    iso: 320,
    focalNum: 23,
    focalDen: 1,
  });
  const exifChunk = buildPngChunk('eXIf', tiff);

  const cabxChunk = buildPngChunk(
    'caBX',
    textEncoder.encode('jumb....c2pa.manifest....trainedAlgorithmicMedia....' + 'A'.repeat(2800))
  );

  const paramsText =
    'parameters\0cinematic street photographer golden hour, natural film grain, 35mm lens\nNegative prompt: plastic skin, oversaturated, blurry\nSteps: 28, Sampler: DPM++ 2M Karras, CFG scale: 6.5, Seed: 409281726, Model: flux1-dev-fp8';
  const textChunk = buildPngChunk('tEXt', textEncoder.encode(paramsText));

  const xmpXml = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:iptcExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" iptcExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const itxtData = concatBytes([
    textEncoder.encode('XML:com.adobe.xmp\0'),
    new Uint8Array([0, 0, 0, 0]),
    textEncoder.encode(xmpXml),
  ]);
  const itxtChunk = buildPngChunk('iTXt', itxtData);

  const finalBytes = injectPngChunks(base, [srgbChunk, exifChunk, cabxChunk, textChunk, itxtChunk]);
  const blobPart = new Uint8Array(finalBytes.byteLength);
  blobPart.set(finalBytes);
  return new File([blobPart], 'editorial_upscaled_sdxl.png', { type: 'image/png' });
}
