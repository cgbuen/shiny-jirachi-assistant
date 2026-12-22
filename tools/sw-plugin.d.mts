import type { Plugin } from 'vite';

export function renderServiceWorker(template: string, version: string, urls: string[]): string;
export function swPlugin(): Plugin;
