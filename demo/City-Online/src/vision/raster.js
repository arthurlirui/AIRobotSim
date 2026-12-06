// Raster plumbing: image files → ImageData, and mask → preview canvas.

export function fileToImageData(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(imageToImageData(img));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image: ' + file.name));
    };
    img.src = url;
  });
}

export function imageToImageData(img) {
  // Cap the working resolution — the vision pipeline is CPU-side JS, 1 MP is
  // plenty for a few km² at 0.5–2 m/px.
  const MAX_PIXELS = 1 << 20;
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  let scale = 1;
  if (w * h > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (w * h));
  w = Math.max(32, Math.round(w * scale));
  h = Math.max(32, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

// Draw an ImageData into a preview canvas (letterboxed fit).
export function drawPreview(canvas, imageData) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / imageData.width, canvas.height / imageData.height);
  const w = imageData.width * scale;
  const h = imageData.height * scale;
  const ox = (canvas.width - w) / 2;
  const oy = (canvas.height - h) / 2;

  const src = document.createElement('canvas');
  src.width = imageData.width;
  src.height = imageData.height;
  src.getContext('2d').putImageData(imageData, 0, 0);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(src, ox, oy, w, h);
  return { scale, ox, oy }; // preview-space transform for overlays
}

export function makeImageData(width, height, fill = [0, 0, 0, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = fill[3];
  }
  return new ImageData(data, width, height);
}
