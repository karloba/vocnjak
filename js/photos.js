// Photo pipeline: file -> EXIF-correct downscale (max 1280px) -> JPEG blob -> IndexedDB.
// Object URLs are cached per photo id and revoked on view teardown via revokeAll().

import { put, del, byIndex, uid } from './db.js';

const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.8;

async function loadBitmap(file) {
  try {
    // imageOrientation:'from-image' applies EXIF rotation (phone photos)
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Fallback for browsers without options support
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image load failed')); };
      img.src = url;
    });
  }
}

export async function compressImage(file) {
  const src = await loadBitmap(file);
  const w = src.width;
  const h = src.height;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const cw = Math.round(w * scale);
  const ch = Math.round(h * scale);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  canvas.getContext('2d').drawImage(src, 0, 0, cw, ch);
  if (src.close) src.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

export async function addPhoto(file, { treeId, recordId = null, caption = '' }) {
  const blob = await compressImage(file);
  const photo = {
    id: uid(),
    treeId,
    recordId,
    blob,
    caption,
    createdAt: new Date().toISOString(),
  };
  await put('photos', photo);
  return photo;
}

export function photosForTree(treeId) {
  return byIndex('photos', 'treeId', treeId);
}

export async function deletePhoto(id) {
  releaseURL(id);
  return del('photos', id);
}

const urlCache = new Map();

export function photoURL(photo) {
  if (!urlCache.has(photo.id)) {
    urlCache.set(photo.id, URL.createObjectURL(photo.blob));
  }
  return urlCache.get(photo.id);
}

function releaseURL(id) {
  const url = urlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(id);
  }
}

export function revokeAll() {
  for (const url of urlCache.values()) URL.revokeObjectURL(url);
  urlCache.clear();
}
