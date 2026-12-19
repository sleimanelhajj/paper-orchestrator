export function openReader(articleId: string, page?: number): void {
  window.dispatchEvent(new CustomEvent('studio:open-reader', { detail: { articleId, page } }))
}
