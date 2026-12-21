// What can be attached to a ticket, and how big it is.
export const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv';
export const MAX_BYTES = 5 * 1048576;
export const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const tooBig = (f) => f.size > MAX_BYTES;
