const supportedMimeTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function assetToBlob(asset) {
  if (!asset || !supportedMimeTypes.has(asset.mimeType) || typeof asset.data !== 'string') {
    throw new TypeError('Expected a PNG, JPEG, GIF or WebP profile image.');
  }
  const binary = atob(asset.data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: asset.mimeType });
}

// Convert an imported/profile image into the SS-550 reference driver's face format.
// This only returns bytes; it does not open or write to a HID device.
export async function encodeSs550KeyImage(asset, { quality = 0.9, base64 = false } = {}) {
  if (!Number.isFinite(quality) || quality < 0.1 || quality > 1) {
    throw new RangeError('JPEG quality must be between 0.1 and 1.');
  }
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && asset instanceof HTMLCanvasElement;
  let bitmap = null;
  let imageSource = asset;
  if (!isCanvas) {
    const blob = assetToBlob(asset);
    if (blob.size > 8 * 1024 * 1024) throw new RangeError('Profile image exceeds 8 MB.');
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    imageSource = bitmap;
  }
  try {
    if (!imageSource.width || !imageSource.height || imageSource.width * imageSource.height > 32_000_000) {
      throw new RangeError('Profile image dimensions are unsupported.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = 100;
    canvas.height = 100;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is unavailable.');

    const scale = Math.max(100 / imageSource.width, 100 / imageSource.height);
    const width = imageSource.width * scale;
    const height = imageSource.height * scale;
    context.fillStyle = '#000000';
    context.fillRect(0, 0, 100, 100);
    context.translate(100, 100);
    context.rotate(Math.PI);
    context.drawImage(imageSource, (100 - width) / 2, (100 - height) / 2, width, height);

    // The page endpoint needs base64 directly. These fixed 100px canvases avoid
    // idle-time scheduling and a Blob -> buffer -> binary -> base64 round trip.
    if (base64) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (!url.startsWith('data:image/jpeg;base64,')) throw new Error('JPEG encoding failed.');
      return url.slice(url.indexOf(',') + 1);
    }
    const jpeg = await new Promise((resolve, reject) => {
      canvas.toBlob((output) => output ? resolve(output) : reject(new Error('JPEG encoding failed.')), 'image/jpeg', quality);
    });
    return new Uint8Array(await jpeg.arrayBuffer());
  } finally {
    bitmap?.close();
  }
}
