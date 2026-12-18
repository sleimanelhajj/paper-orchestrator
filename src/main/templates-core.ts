export function templateDisplayName(id: string): string {
  const m = /^(cvpr|iclr)(\d{4})$/i.exec(id)
  return m ? `${m[1].toUpperCase()} ${m[2]}` : id
}
