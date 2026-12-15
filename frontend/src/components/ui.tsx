import { useState, type ReactNode } from 'react';
import { ApiError } from '../api';

/** Minimal line icons (the interface keeps icons to a few places on purpose). */
export function PawIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true" focusable="false">
      <ellipse cx="14" cy="27" rx="7" ry="9" />
      <ellipse cx="26" cy="15" rx="7" ry="9" />
      <ellipse cx="40" cy="15" rx="7" ry="9" />
      <ellipse cx="52" cy="27" rx="7" ry="9" />
      <path d="M33 30c-9 0-19 13-19 20 0 5 4 7 8 7 4 0 7-3 11-3s7 3 11 3c4 0 8-2 8-7 0-7-10-20-19-20z" />
    </svg>
  );
}

export function BellIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6 9a6 6 0 1 1 12 0c0 6 2 7.5 2 7.5H4S6 15 6 9z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

/** Photos shipped with the application (frontend/public/photos); a soft paw block shows if a file cannot be loaded. */
export type PhotoName = 'dog' | 'cat' | 'rabbit' | 'spa' | 'spa2' | 'vet' | 'vet2' | 'hotel' | 'hotel2' | 'hero' | 'home' | 'clinic' | 'svc-spa' | 'svc-vet' | 'svc-hotel';

export const petPhoto = (species: string): PhotoName => (species === 'Chó' ? 'dog' : species === 'Mèo' ? 'cat' : 'rabbit');

/** The photo of a facility follows its main service; two photos per type, chosen by the id so that the same facility always keeps the same photo. */
export function facilityPhoto(types: string[], id = ''): PhotoName {
  const base = types.includes('VETERINARY') ? 'vet' : types.includes('BOARDING') ? 'hotel' : 'spa';
  const sum = [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
  return (sum % 2 ? `${base}2` : base) as PhotoName;
}

/** Decorative photo (the text next to it already names the pet or the facility). */
export function Photo({ name, className = '' }: { name: PhotoName; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className={`photo photo-fallback ${className}`} aria-hidden="true">
        <PawIcon />
      </span>
    );
  }
  return <img className={`photo ${className}`} src={`/photos/${name}.webp`} alt="" onError={() => setFailed(true)} />;
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info' | 'warning'; children: ReactNode }) {
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Shows an API error (message of the server) as an alert. */
export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return <Alert>{error instanceof ApiError ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.'}</Alert>;
}

/** Label, control and the error text of one form field (fields with errors are highlighted). */
export function Field({ label, error, hint, children, htmlFor }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className={`field${error ? ' field-error' : ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error ? <small className="hint">{hint}</small> : null}
      {error ? (
        <small className="error-text" id={`${htmlFor}-error`}>
          {error}
        </small>
      ) : null}
    </div>
  );
}

export function Spinner({ text = 'Đang tải…' }: { text?: string }) {
  return (
    <p className="muted" role="status">
      {text}
    </p>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-title">
      <h1>{title}</h1>
      <div className="page-actions">{children}</div>
    </div>
  );
}

/** Placeholder of a page of Sprint 5 that is not built yet. The owner of the use case replaces the component of the page. */
export function ComingSoon({ useCase, title }: { useCase: string; title: string }) {
  return (
    <div className="card">
      <h1>{title}</h1>
      <p className="muted">Chức năng {useCase} đang được phát triển trong Sprint 5.</p>
    </div>
  );
}
