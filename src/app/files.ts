import { toast } from '@/state/toast';

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadText(name: string, text: string, type = 'text/plain') {
  downloadBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to the clipboard.', 'success');
  } catch {
    toast('Copying is blocked by the browser. Select the text and copy it manually.', 'error');
  }
}

export function readFileText(file: File, maxBytes: number): Promise<string> {
  if (file.size > maxBytes) return Promise.reject(new Error(`${file.name} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`));
  return file.text();
}

export function fileStamp(d = new Date()): string {
  return d.toISOString().slice(0, 16).replace(/[:T]/g, '-');
}
