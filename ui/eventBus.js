// ui/eventBus.js
// Simple event bus for decoupled module communication
// Usage: import { on, off, emit } from './eventBus.js';

const listeners = {};

/**
 * Subscribe to an event
 * @param {string} event
 * @param {Function} handler
 */
export function on(event, handler) {
  if (!listeners[event]) listeners[event] = [];
  listeners[event].push(handler);
}

/**
 * Unsubscribe from an event
 * @param {string} event
 * @param {Function} handler
 */
export function off(event, handler) {
  if (!listeners[event]) return;
  listeners[event] = listeners[event].filter(h => h !== handler);
}

/**
 * Emit an event to all subscribers
 * @param {string} event
 * @param {any} payload
 */
export function emit(event, payload) {
  if (!listeners[event]) return;
  // Copy to avoid mutation during iteration
  [...listeners[event]].forEach(handler => handler(payload));
}
