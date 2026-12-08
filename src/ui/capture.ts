export function download(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function pickWebmType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
}

/** Records the canvas for `seconds` of wall time; resolves with a WebM blob. */
export function recordCanvas(canvas: HTMLCanvasElement, seconds: number, fps = 60): Promise<Blob> {
  const type = pickWebmType();
  if (!type || !('captureStream' in canvas)) return Promise.reject(new Error('WebM recording is not supported in this browser'));
  const stream = canvas.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  return new Promise((resolve, reject) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
    rec.onerror = () => reject(new Error('MediaRecorder error'));
    rec.start(250);
    setTimeout(() => rec.stop(), seconds * 1000);
  });
}
