/**
 * The views a page does not open on wait in `<template data-view>` holders (`ViewHolder.astro`), so their text is not
 * part of the page until they first show. Their elements exist from the start, in the holder's inert content: the
 * features find and bind them there (`must`, `everywhere`), and `mountView` moves them into the page as they are,
 * listeners and state included.
 */
const heldContents = (): DocumentFragment[] => [...document.querySelectorAll<HTMLTemplateElement>('template[data-view]')].map(holder => holder.content);

/** The element in the page or in a view not shown yet. */
export function must<T extends HTMLElement = HTMLElement>(selector: string): T {
  let element = document.querySelector<T>(selector);
  if (!element) for (const content of heldContents()) element ??= content.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

/** Every match in the page and in the views not shown yet. */
export function everywhere<T extends Element = HTMLElement>(selector: string): T[] {
  return [document, ...heldContents()].flatMap(root => [...root.querySelectorAll<T>(selector)]);
}

/** Puts a held view on the page, in its place among the views; a view already there stays as it is. */
export function mountView(name: string): void {
  const holder = document.querySelector<HTMLTemplateElement>(`template[data-view="${name}"]`);
  holder?.replaceWith(holder.content);
}

export function downloadJson(fileName: string, json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
