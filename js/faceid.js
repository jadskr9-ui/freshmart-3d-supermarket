// Face ID with the webcam, using face-api.js (runs in the browser).
// The camera picture never leaves the computer: only 128 numbers that
// describe the face are sent to PHP, which compares them with the saved face.

const LIB = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/dist/face-api.esm.js';
const MODELS = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/';

let faceapi = null;
let loading = null;
let stream = null;

export function cameraSupported() {
  return window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
}

export function loadFaceModels() {
  if (!loading) {
    loading = (async () => {
      faceapi = await import(LIB);
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODELS);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODELS);
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODELS);
    })().catch(e => { loading = null; throw new Error('Could not load Face ID (needs internet): ' + e.message); });
  }
  return loading;
}

export async function startCamera(video) {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false });
  video.srcObject = stream;
  await video.play();
}

export function stopCamera(video) {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
  if (video) video.srcObject = null;
}

/**
 * Looks at the camera until it has `samples` good pictures of one face,
 * then returns the average descriptor (128 numbers).
 * onProgress(0..1, message) is called while scanning.
 */
export async function scanFace(video, { samples = 3, timeout = 12000, onProgress = () => {} } = {}) {
  await loadFaceModels();
  const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
  const found = [];
  const end = Date.now() + timeout;
  while (found.length < samples) {
    if (Date.now() > end) throw new Error(found.length ? 'Hold still and look at the camera.' : 'No face found. Look straight at the camera with good light.');
    const all = await faceapi.detectAllFaces(video, opts).withFaceLandmarks().withFaceDescriptors();
    if (all.length > 1) onProgress(found.length / samples, 'Only one person please');
    else if (all.length === 1 && all[0].detection.score > 0.6) {
      found.push(all[0].descriptor);
      onProgress(found.length / samples, 'Face found…');
    } else onProgress(found.length / samples, 'Looking for your face…');
    await new Promise(r => setTimeout(r, 120));
  }
  const avg = new Array(128).fill(0);
  for (const d of found) for (let i = 0; i < 128; i++) avg[i] += d[i] / found.length;
  return avg;
}

async function post(action, body) {
  const res = await fetch('api/auth.php?action=' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export const faceLogin    = descriptor => post('face_login', { descriptor });
export const pinLogin     = pin => post('pin_login', { pin });
export const logout       = () => post('logout', {});
export async function authStatus() {
  const res = await fetch('api/auth.php?action=status');
  const data = await res.json().catch(() => ({ error: 'Server error' }));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}
export const registerFace = (descriptor, label = 'Face') => post('register_face', { descriptor, label });
