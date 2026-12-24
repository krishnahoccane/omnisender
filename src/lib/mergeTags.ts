import type { Contact } from '../shared/types.ts';

export function extractMergeTags(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const token = (match[1] || match[2] || '').trim();
    if (token) found.add(token);
  }
  return Array.from(found);
}

export function getContactValue(contact: Contact | undefined, field: string): string {
  if (!contact) return '';
  const low = field.trim().toLowerCase();
  if (['name', 'full name', 'fullname'].includes(low)) return contact.name;
  if (['phone', 'mobile', 'whatsapp', 'number'].includes(low)) return contact.phone;
  if (['email', 'email address'].includes(low)) return contact.email;
  if (['company', 'organization'].includes(low)) return contact.company;
  if (['city', 'location'].includes(low)) return contact.city;
  for (const [k, v] of Object.entries(contact.customFields)) {
    if (k.trim().toLowerCase() === low) return v;
  }
  return '';
}

export function renderPreviewText(
  template: string,
  contact: Contact | undefined,
  mergeTagMap: Record<string, string>,
): string {
  if (!template) return '';
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g,
    (full, dbl: string | undefined, sgl: string | undefined) => {
      const tag = (dbl || sgl || '').trim();
      const mappedCol = mergeTagMap[tag] || tag;
      const val = getContactValue(contact, mappedCol);
      return val !== '' ? val : full;
    },
  );
}

export function sanitizePreviewHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\b(href|src)\s*=\s*["']\s*javascript:[^"']*["']/gi, '$1="#"');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}
