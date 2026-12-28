import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useExit } from './components';
import { dayLabel, formatEur, todayLocal } from './format';
import { inLeva, parseReceipt, type Receipt } from './receipt';

const SIZE = 800; // px, side of the square that is searched for a code
const FOUND_MS = 750; // how long the found amount shows before the camera closes

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Няма достъп до камерата. Разреши я за този сайт в настройките на браузъра и опитай пак. Сумата може да се въведе и на ръка.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Не намирам камера. Въведи сумата на ръка.';
  return 'Камерата не тръгна. Затвори други приложения, които я ползват, и опитай пак.';
}

// Full-screen camera that looks for the QR code of a fiscal receipt. Everything happens on the
// phone: no picture is kept or sent. It grows out of the button at `from` and shrinks back into it.
// The camera stops when a receipt is found, on close, and when the app goes to the background.
export function Scanner({ from, isSaved, onFound, onClose }: {
  from: { x: number; y: number };
  isSaved: (id: string) => boolean;
  onFound: (r: Receipt) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [round, setRound] = useState(0); // +1 = look for another receipt
  const [found, setFound] = useState<Receipt | null>(null);
  const [ask, setAsk] = useState(false); // found, but saved before
  const [other, setOther] = useState(false); // saw a QR code that is not a receipt
  const [failed, setFailed] = useState('');
  const result = useRef<Receipt | null>(null);
  const { closing, requestClose } = useExit(() => {
    onClose();
    if (result.current) onFound(result.current);
  });
  const act = useRef({ requestClose, isSaved });
  act.current = { requestClose, isSaved };

  function finish(r: Receipt) {
    result.current = r;
    act.current.requestClose();
  }

  useEffect(() => {
    let on = true;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const stop = () => {
      on = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return setFailed('Този браузър не дава камерата. Въведи сумата на ръка.');
      // The reader is a separate file, loaded at the first scan: nobody waits for it at start.
      const reader = import('qr/decode.js');
      reader.catch(() => {}); // handled below, after the camera
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
      } catch (e) {
        if (on) setFailed(cameraError(e));
        return;
      }
      const el = video.current;
      if (!on || !el) return stop();
      el.srcObject = stream;
      el.play().catch(() => {}); // interrupted by a quick close
      let decode: (typeof import('qr/decode.js'))['default'];
      try {
        decode = (await reader).default;
      } catch {
        if (on) setFailed('Първото сканиране след обновяване иска интернет. Провери връзката и опитай пак.');
        return stop();
      }

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return setFailed('Камерата не тръгна. Въведи сумата на ръка.');
      let near = false;
      const look = () => {
        if (!on) return;
        const side = Math.min(el.videoWidth, el.videoHeight);
        if (side > 0) {
          // By turns the whole square and its middle: the second reads small codes from further away.
          const part = near ? side * 0.55 : side;
          near = !near;
          canvas.width = canvas.height = Math.round(Math.min(SIZE, part));
          ctx.drawImage(el, (el.videoWidth - part) / 2, (el.videoHeight - part) / 2, part, part, 0, 0, canvas.width, canvas.height);
          let text = '';
          try {
            text = decode(ctx.getImageData(0, 0, canvas.width, canvas.height));
          } catch {
            /* no code in this frame */
          }
          const r = text ? parseReceipt(text) : null;
          if (r) {
            el.pause();
            stop();
            setOther(false);
            setFound(r);
            navigator.vibrate?.(30);
            timer = window.setTimeout(() => (act.current.isSaved(r.id) ? setAsk(true) : finish(r)), FOUND_MS);
            return;
          }
          if (text) setOther(true);
        }
        timer = window.setTimeout(look, 80);
      };
      look();
    }
    void start();
    return stop;
  }, [round]);

  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && act.current.requestClose();
    const onHide = () => document.hidden && act.current.requestClose();
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      document.body.style.overflow = overflow;
    };
  }, []);

  function again() {
    setAsk(false);
    setFound(null);
    setRound((n) => n + 1);
  }

  const r = Math.hypot(Math.max(from.x, window.innerWidth - from.x), Math.max(from.y, window.innerHeight - from.y));
  const message = failed || (ask ? 'Тази бележка вече е записана.' : other ? 'Това не е касова бележка. Потърси кода най-долу на бележката.' : 'Насочи камерата към QR кода');
  return (
    <div
      className={`scanner${closing ? ' closing' : ''}${found ? ' found' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Сканиране на касова бележка"
      style={{ '--x': `${from.x}px`, '--y': `${from.y}px`, '--r': `${Math.ceil(r)}px` } as CSSProperties}
    >
      <video ref={video} muted playsInline />
      {!failed && (
        <div className="scanner-frame" aria-hidden="true">
          <svg viewBox="0 0 100 100"><path d="M2 26V14A12 12 0 0 1 14 2H26M74 2H86A12 12 0 0 1 98 14V26M98 74V86A12 12 0 0 1 86 98H74M26 98H14A12 12 0 0 1 2 86V74" /></svg>
        </div>
      )}
      <span className="scanner-got">
        {found && `${inLeva(found) ? `${found.amount.toFixed(2).replace('.', ',')} лв.` : formatEur(found.amount)} · ${found.date === todayLocal() ? 'днес' : dayLabel(found.date)}`}
      </span>
      <h2>Касова бележка</h2>
      <div className="scanner-foot">
        <p role="status" className={ask || other ? 'bad' : undefined}>{message}</p>
        <div>
          {ask && found ? (
            <>
              <button type="button" onClick={again}>Друга бележка</button>
              <button type="button" className="go" onClick={() => finish(found)}>Попълни пак</button>
            </>
          ) : (
            <button type="button" ref={closeButton} onClick={requestClose}>Затвори</button>
          )}
        </div>
      </div>
    </div>
  );
}
