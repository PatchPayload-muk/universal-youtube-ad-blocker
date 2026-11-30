/**
 * Helpers shared by the popup and the options page.
 */
import { api } from '../lib/api.js';

const PROPERTY_ATTRIBUTES = new Set(['checked', 'disabled', 'value', 'selected', 'hidden']);

/**
 * Creates an element without using innerHTML.
 * @param {string} tag
 * @param {Record<string, unknown>} [attributes]
 * @param {...(Node|string|null|false|undefined)} children
 */
export function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (PROPERTY_ATTRIBUTES.has(key)) node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  node.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
  return node;
}

/**
 * Sends a request to the background worker and unwraps the response.
 * @param {string} type
 * @param {object} [payload]
 */
export async function send(type, payload = {}) {
  const response = await api.runtime.sendMessage({ type, ...payload });
  if (!response || response.ok !== true) throw new Error(response?.error ?? 'The request failed');
  return response.data;
}

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = ['light', 'dark'].includes(theme) ? theme : 'system';
};

export const formatNumber = (value) => new Intl.NumberFormat().format(value ?? 0);

export function formatRelative(timestamp) {
  if (!Number.isFinite(timestamp)) return 'Never updated';
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'Updated just now';
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Updated ${hours} h ago`;
  return `Updated ${Math.round(hours / 24)} d ago`;
}

/**
 * Builds an accessible toggle switch.
 * @param {{checked: boolean, label: string, disabled?: boolean, onChange: (checked: boolean) => void}} options
 */
export function createSwitch({ checked, label, disabled = false, onChange }) {
  const input = h('input', {
    type: 'checkbox',
    role: 'switch',
    'aria-label': label,
    checked,
    disabled,
    onChange: () => onChange(input.checked),
  });
  return h('label', { className: 'switch' }, input, h('span', { className: 'track' }));
}
