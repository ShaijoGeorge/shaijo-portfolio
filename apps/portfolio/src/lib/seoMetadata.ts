export interface DocumentMetadata {
  title: string;
  description: string;
}

export function applyDocumentMetadata({ title, description }: DocumentMetadata): void {
  if (typeof document === 'undefined') {
    return;
  }

  document.title = title;

  let metaDescription = document.querySelector('meta[name="description"]');
  if (!metaDescription) {
    metaDescription = document.createElement('meta');
    metaDescription.setAttribute('name', 'description');
    document.head.appendChild(metaDescription);
  }
  metaDescription.setAttribute('content', description);
}
