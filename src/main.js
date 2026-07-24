const fileInput = document.getElementById('file-input');
const fileNameEl = document.getElementById('file-name');
const video = document.getElementById('video');
const emptyState = document.getElementById('empty-state');
const saveCurrentBtn = document.getElementById('save-current');
const saveFirstBtn = document.getElementById('save-first');
const saveLastBtn = document.getElementById('save-last');
const statusEl = document.getElementById('status');

const saveButtons = [saveCurrentBtn, saveFirstBtn, saveLastBtn];

let objectUrl = null;
let exportInProgress = false;

function revokeObjectUrl() {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

function setStatus(message) {
  statusEl.textContent = message ?? '';
}

function setVideoVisible(visible) {
  video.classList.toggle('is-visible', visible);
  emptyState.classList.toggle('is-hidden', visible);
}

function baseDownloadName() {
  return fileInput.files?.[0]?.name?.replace(/\.[^.]+$/, '') || 'frame';
}

function updateSaveButtons() {
  const dimsOk =
    video.src &&
    video.readyState >= 2 &&
    video.videoWidth > 0 &&
    video.videoHeight > 0;
  const durationOk =
    Number.isFinite(video.duration) && video.duration > 0;
  const busy = exportInProgress;

  saveCurrentBtn.disabled = !dimsOk || busy;
  saveFirstBtn.disabled = !dimsOk || busy;
  saveLastBtn.disabled = !dimsOk || !durationOk || busy;
}

function setExportBusy(busy) {
  exportInProgress = busy;
  updateSaveButtons();
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  revokeObjectUrl();
  video.removeAttribute('src');
  video.load();
  setVideoVisible(false);
  setExportBusy(false);
  saveButtons.forEach((b) => {
    b.disabled = true;
  });
  setStatus('');

  if (!file) {
    fileNameEl.textContent = 'No file selected';
    return;
  }

  fileNameEl.textContent = file.name;
  objectUrl = URL.createObjectURL(file);
  video.src = objectUrl;
  setVideoVisible(true);
});

video.addEventListener('loadeddata', () => {
  updateSaveButtons();
  setStatus('');
});

video.addEventListener('error', () => {
  setStatus(
    'Could not load this video. Try another file or format supported by your browser.'
  );
  saveButtons.forEach((b) => {
    b.disabled = true;
  });
});

['loadedmetadata', 'canplay', 'seeked', 'durationchange'].forEach((ev) => {
  video.addEventListener(ev, updateSaveButtons);
});

function formatTimeTag(seconds) {
  const s = Math.max(0, seconds || 0);
  const ms = Math.round((s % 1) * 1000);
  const total = Math.floor(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(h)}${pad(m)}${pad(sec)}-${pad(ms, 3)}`;
}

function seekTo(time) {
  const v = video;
  const max = Number.isFinite(v.duration) ? v.duration : time;
  const clamped = Math.max(0, Math.min(time, max));

  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - clamped) < 0.0005) {
      requestAnimationFrame(() => resolve());
      return;
    }
    const done = () => {
      v.removeEventListener('seeked', done);
      resolve();
    };
    v.addEventListener('seeked', done, { once: true });
    v.currentTime = clamped;
  });
}

function waitPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function drawFrameToBlob() {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) {
    return Promise.resolve({
      error: 'No frame available yet. Try moving the playhead slightly.',
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.resolve({ error: 'Could not create image context.' });
  }

  try {
    ctx.drawImage(video, 0, 0, w, h);
  } catch {
    return Promise.resolve({
      error:
        'This video cannot be exported (browser or codec restriction).',
    });
  }

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve({ error: 'Failed to encode PNG.' });
          return;
        }
        resolve({ blob });
      },
      'image/png',
      1
    );
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function captureAtTimeAndRestore(targetTime, downloadFilename) {
  const resumeTime = video.currentTime;
  const wasPaused = video.paused;
  video.pause();
  setExportBusy(true);
  setStatus('Preparing frame…');

  try {
    await seekTo(targetTime);
    await waitPaint();
    const result = await drawFrameToBlob();
    if (result.error) {
      setStatus(result.error);
      return;
    }
    triggerDownload(result.blob, downloadFilename);
    setStatus('Image saved.');
  } finally {
    await seekTo(resumeTime);
    if (!wasPaused) {
      video.play().catch(() => {});
    }
    setExportBusy(false);
  }
}

saveCurrentBtn.addEventListener('click', async () => {
  setExportBusy(true);
  setStatus('Saving…');
  await waitPaint();
  const result = await drawFrameToBlob();
  if (result.error) {
    setStatus(result.error);
    setExportBusy(false);
    return;
  }
  const name = `${baseDownloadName()}-${formatTimeTag(video.currentTime)}.png`;
  triggerDownload(result.blob, name);
  setStatus('Image saved.');
  setExportBusy(false);
});

saveFirstBtn.addEventListener('click', async () => {
  await captureAtTimeAndRestore(0, `${baseDownloadName()}-first.png`);
});

saveLastBtn.addEventListener('click', async () => {
  const dur = video.duration;
  if (!Number.isFinite(dur) || dur <= 0) {
    setStatus('Duration is not available for this video yet.');
    return;
  }
  const epsilon = 1 / 30;
  const t = Math.max(0, dur - epsilon);
  await captureAtTimeAndRestore(t, `${baseDownloadName()}-last.png`);
});

window.addEventListener('beforeunload', revokeObjectUrl);
