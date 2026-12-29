import { useEffect, useState } from 'react';
import { ErrorBox, Sheet } from './components';
import { monthLabel } from './format';
import { IconCheck } from './icons';
import { errorText } from './messages';

// The month as a PDF (admin only). Two steps on purpose: a phone lets a page share or save a file
// only right after a tap, and collecting the data takes longer than that.
function ExportSheet({ month, onClose }: { month: string; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let gone = false;
    setError('');
    import('./report/month')
      .then((m) => m.monthPdf(month))
      .then((f) => !gone && setFile(f))
      .catch((e) => !gone && setError(e instanceof TypeError ? 'Не успях да направя файла. Провери връзката и опитай пак.' : errorText(e)));
    return () => { gone = true; };
  }, [month, tries]);

  function save() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  const canShare = file !== null && !!navigator.canShare?.({ files: [file] });

  return (
    <Sheet title={`PDF за ${monthLabel(month)}`} onClose={onClose}>
      <div className="export">
        {error ? (
          <ErrorBox message={error} onRetry={() => setTries((n) => n + 1)} />
        ) : (
          <>
            <p className="export-state" role="status">
              {file ? <IconCheck size={20} /> : <span className="spinner" aria-hidden="true" />}
              {file ? `Готов е: ${file.name}, ${Math.max(1, Math.round(file.size / 1024))} KB` : 'Събирам разходите…'}
            </p>
            {canShare && (
              <button type="button" className="primary" onClick={() => void navigator.share({ files: [file!] }).catch(() => {})}>Сподели</button>
            )}
            <button type="button" className={canShare ? 'secondary' : 'primary'} disabled={!file} onClick={save}>Запази файла</button>
            <p className="muted">Вътре са имената и всички разходи на семейството за месеца. Внимавай къде го качваш.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}

export function ExportMonth({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary export-button" onClick={() => setOpen(true)}>PDF за {monthLabel(month)}</button>
      {open && <ExportSheet month={month} onClose={() => setOpen(false)} />}
    </>
  );
}
