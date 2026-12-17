import React, { useEffect, useState } from 'react';
import { FileText, X, ExternalLink, AlertCircle, Loader2 } from 'lucide-react';
import { apiClient } from '../../api/client';

export default function PdfCitationModal({ citation, courseId, onClose }) {
  const [pdfUrl, setPdfUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!citation || !courseId || !citation.document_id) return;
    let active = true;
    let createdUrl = '';

    setLoading(true);
    setError('');
    setPdfUrl('');

    apiClient.documentPdf(courseId, citation.document_id)
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Không thể tải tệp PDF gốc.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [citation, courseId]);

  if (!citation) return null;

  const pageNumber = citation.page && Number(citation.page) > 0 ? Number(citation.page) : 1;
  const targetUrl = pdfUrl ? `${pdfUrl}#page=${pageNumber}` : '';

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1200 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Xem tài liệu ${citation.filename || 'PDF'}`}
    >
      <div
        className="modal-box glass-panel"
        style={{
          width: 'min(960px, 94vw)',
          maxWidth: '94vw',
          height: 'min(86vh, 780px)',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            borderBottom: '1px solid var(--line)',
            background: 'var(--navy)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <FileText size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: '0.94rem', color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {citation.filename || 'Tài liệu học phần'}
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {citation.page != null ? `Mở tại trang ${citation.page}` : 'Toàn bộ tài liệu'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {targetUrl && (
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} />
                <span>Mở tab mới</span>
              </a>
            )}
            <button
              type="button"
              className="shell-icon"
              onClick={onClose}
              aria-label="Đóng trình xem PDF"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, background: 'var(--navy)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--muted)', fontSize: '0.9rem' }}>
              <Loader2 size={18} className="spin-icon" />
              <span>Đang tải tệp PDF gốc…</span>
            </div>
          ) : error ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '24px', textAlign: 'center', color: 'var(--gap)' }}>
              <AlertCircle size={26} />
              <span>{error}</span>
            </div>
          ) : (
            <iframe
              title={`${citation.filename || 'PDF'} - Trang ${pageNumber}`}
              src={targetUrl}
              style={{ width: '100%', height: '100%', border: 0 }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
