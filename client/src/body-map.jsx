import React, { useEffect, useRef, useState } from 'react';
import { Heart, X } from 'lucide-react';
import { api, fmtDate } from './api.js';
import { fmtPartial } from './partial-date.js';
import { Silhouette, Skeleton } from './Figure.jsx';
import { Card } from './cards-a.jsx';
import { Formel, VerlaufFormel } from './formula.jsx';
import './body-map.css';

// Lage der Ringmitten in einem Feld von 100 × 184, Durchmesser siehe body-map.css
const PLACE = {
  nerven: [50, 27],
  hormone: [18, 44.5], immun: [82, 44.5],
  atmung: [50, 62],
  herz: [18, 79.5], leber: [82, 79.5],
  verdauung: [50, 97],
  blut: [18, 114.5], stoffwechsel: [82, 114.5],
  niere: [50, 132],
  knochen: [82, 149],
  vitamine: [50, 167],
};

// Selbst gezeichnete, vereinfachte Organformen (24 × 24), ohne fremde Bilder
const ICON = {
  nerven: <><path d="M12 5 13.8 9.6 18.5 7 16 11.6 21 13 16 14.6 17.5 19.5 13.4 16.4 11.4 21.5 10 16.4 5 18.6 7.6 14 3 11.6 8 10.4 6.4 5.6 10.4 8.6Z" /><circle cx="12" cy="12.6" r="1.8" fill="var(--surface)" /></>,
  hormone: <path d="M8 3C4.500 5 3.500 11 5 16c.8 2.800 4.200 3.200 5 .4.300-1.200 1-1.600 2-1.600s1.700.4 2 1.600c.8 2.800 4.200 2.400 5-.4 1.500-5 .5-11-3-13-1.800 1.500-1.700 4.500-1.900 7.500-.9.600-3.300.600-4.200 0C9.700 7.500 9.800 4.500 8 3Z" />,
  immun: <path d="M12 2.500 20 5.500V11c0 5-3.200 8.600-8 10.500C7.200 19.600 4 16 4 11V5.500Z" />,
  atmung: <><path d="M11 2.500h2V11h-2Z" /><path d="M9.500 7C5.500 8 3 13 3 18.500c0 2 1.500 2.500 3.200 2L10 19Z" /><path d="M14.500 7C18.500 8 21 13 21 18.500c0 2-1.500 2.500-3.200 2L14 19Z" /></>,
  herz: <path d="M12 21C6 16.500 3 13 3 8.800 3 5.800 5.200 4 7.600 4 9.500 4 11.100 5 12 6.700 12.900 5 14.500 4 16.400 4 18.800 4 21 5.800 21 8.800 21 13 18 16.500 12 21Z" />,
  leber: <path d="M2.500 9C4 6 9 5.500 13 6c4 .4 7.500.3 8.500 1.500.8 1.500-1.500 4.500-4.500 5.500-2.500.8-4 1.200-5.500 3-1.800 2.200-4.500 3.500-6.500 2.500C2.500 17.200 1.500 12 2.500 9Z" />,
  verdauung: <path d="M9 2.500h3c0 2 .5 3 2.500 3C18.500 5.500 20.500 8.500 20 12.500 19.500 17.500 15.500 21 10.500 21 7 21 4.500 20 3.500 18l2-2c1.500 1.200 3.500 1.200 5 0C12 14.800 9 12 9 8Z" />,
  blut: <path d="M12 2.500C15 7 18.500 10.800 18.500 15a6.500 6.500 0 0 1-13 0C5.500 10.800 9 7 12 2.500Z" />,
  stoffwechsel: <path d="M13 2C14 6 18.500 8.500 18.500 14.500 18.500 18.700 15.600 21.500 12 21.500S5.500 18.700 5.500 14.800C5.500 12 7 10.300 8 8.500c.8 1 1.200 1.800 1.500 3C12 9.500 13 6 13 2Z" />,
  niere: <><path d="M8 4C4.800 4 2.500 7.500 2.500 12S4.800 20 8 20c2.200 0 3-1.700 2.400-3.500C9.900 15 8.500 14 8.500 12s1.400-3 1.900-4.500C11 5.700 10.200 4 8 4Z" /><path d="M16 4c3.200 0 5.500 3.500 5.500 8s-2.300 8-5.500 8c-2.200 0-3-1.700-2.400-3.500.5-1.500 1.900-2.500 1.900-4.500s-1.400-3-1.900-4.500C13 5.700 13.800 4 16 4Z" /></>,
  vitamine: <path d="M20.500 3.500C11 3.500 4.500 7 4.500 13.500c0 1.700.5 3 1.300 4L3.500 20.500 5 22l2.600-2.700c1 .5 2.100.7 3.400.7 6.500 0 9.500-7 9.500-16.500Z" />,
  knochen: <path d="M8.200 4.200c-1.700 0-3 1.400-3 3.100 0 1.200.700 2.200 1.700 2.700L6.200 16c-1 .500-1.700 1.500-1.700 2.700 0 1.700 1.300 3.100 3 3.100s3-1.400 3-3.100c0-1.200-.700-2.200-1.700-2.700L9.500 10c1-.500 1.700-1.500 1.700-2.700 0-1.700-1.300-3.100-3-3.100Zm7.600 0c-1.700 0-3 1.400-3 3.100 0 1.200.700 2.200 1.700 2.700L15.200 16c-1 .500-1.700 1.500-1.700 2.700 0 1.700 1.300 3.100 3 3.100s3-1.400 3-3.100c0-1.200-.700-2.200-1.700-2.700L18.100 10c1-.500 1.700-1.500 1.700-2.700 0-1.700-1.300-3.100-3-3.100Z" />,
};

const R = 46; // Radius im Feld 100 × 100
const LEN = 2 * Math.PI * R;
const plural = (n, one, many) => `${n.toLocaleString('de-CH')} ${n === 1 ? one : many}`;

export function ago(day, now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const n = Math.round((today - Date.parse(day)) / 86400000);
  if (n < 0) return fmtDate(day);
  if (n === 0) return 'heute';
  if (n === 1) return 'gestern';
  return n < 730 ? `vor ${n} Tagen` : `vor ${Math.floor(n / 365.25)} Jahren`;
}

// Ohne Laborwerte zählt der eigene Verlauf oder der Check-in
const courseText = (s) => {
  const rated = s.apple.filter((a) => a.verlauf);
  if (s.checkin?.auffaellig) return 'siehe Check-in';
  if (rated.some((a) => a.verlauf.weicht_ab)) return 'weicht ab';
  return rated.length ? 'wie üblich' : s.checkin ? 'Check-in gut' : null;
};
const counted = (s) => {
  if (s.bewertet) return `${s.im_bereich} von ${s.bewertet}`;
  if (courseText(s)) return courseText(s);
  const n = s.werte.length || s.apple.length;
  if (n) return plural(n, 'Wert', 'Werte');
  const b = (s.berichte || []).length;
  return b ? plural(b, 'Angabe', 'Angaben') : 'keine Daten';
};

function Ring({ s, onOpen }) {
  const [x, y] = PLACE[s.id];
  const share = s.bewertet ? s.im_bereich / s.bewertet : (courseText(s) || (s.berichte || []).length) ? 1 : 0;
  const label = `${s.name}: ${counted(s)}${s.bewertet ? ' Werten im Referenzbereich' : s.letzte_messung ? ' ohne Referenzbereich' : ''}${s.bewertet && s.apple.some((a) => a.verlauf?.weicht_ab) ? ', weicht vom eigenen Verlauf ab' : ''}${s.letzte_messung ? `, letzte Messung ${ago(s.letzte_messung)}` : ''}`;
  return (
    <button type="button" className={`organ ${s.ampel}`} style={{ left: `${x}%`, top: `${y / 1.84}%` }} aria-label={label} onClick={() => onOpen(s.id)}>
      <svg className="organ-ring" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="track" cx="50" cy="50" r={R} />
        {share > 0 && <circle className="arc" cx="50" cy="50" r={R} strokeDasharray={`${share * LEN} ${LEN}`} transform="rotate(-90 50 50)" />}
      </svg>
      <svg className="organ-icon" viewBox="0 0 24 24" aria-hidden="true">{ICON[s.id]}</svg>
      <span className="organ-name">{s.id === 'knochen' ? 'Knochen' : s.name}</span>
      {!s.bewertet && <span className="organ-age">{counted(s)}</span>}
      {s.letzte_messung && <span className="organ-age">{ago(s.letzte_messung)}</span>}
      {s.bewertet > 0 && <span className="organ-count"><b>{s.im_bereich}</b> von {s.bewertet}</span>}
    </button>
  );
}

const num = (n, digits = 3) => n.toLocaleString('de-CH', { maximumFractionDigits: digits });
function refText({ ref_low: lo, ref_high: hi }) {
  if (lo != null && hi != null) return `Referenz ${num(lo)} bis ${num(hi)}`;
  if (lo != null) return `Referenz ab ${num(lo)}`;
  if (hi != null) return `Referenz bis ${num(hi)}`;
  return 'kein Referenzbereich im Befund';
}

function Werte({ list }) {
  return (
    <ul className="organ-values">
      {list.map((w, i) => (
        <li key={i}>
          <div className="organ-value">
            <b>{w.parameter}</b>
            <span>{w.wert == null ? w.text : num(w.wert)} {w.einheit}</span>
          </div>
          <div className="organ-value small muted">
            <span>{refText(w)} · {fmtDate(w.datum)}</span>
            <span className={`verdict ${w.bewertung === 'im Bereich' ? 'ok' : w.bewertung === 'ohne Referenz' ? '' : 'off'}`}>{w.bewertung === 'ohne Referenz' ? 'nicht bewertet' : w.bewertung}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function VeraenderungFormel({ a }) {
  const now = num(a.mittel_letzte_30_tage, 2);
  const before = num(a.mittel_davor_30_tage, 2);
  return <Formel id="veraenderung-30" name={a.parameter} values={[['Ø letzte 30 Tage', now], ['Ø 30 Tage davor', before]]} calc={`(${now} − ${before}) ÷ ${before} × 100 = ${num(a.veraenderung_prozent, 1)} %`} />;
}

const digits = (n) => (Math.abs(n) < 100 ? 1 : 0);
// Mit genug Tagen steht der Vergleich, aus dem die Farbe entsteht, sonst nur der Durchschnitt
function AppleListe({ list }) {
  return (
    <ul className="organ-values">
      {list.map((a) => {
        const v = a.verlauf;
        const value = v ? v.letzte_7_tage : a.mittel_letzte_30_tage;
        return (
          <li key={a.parameter}>
            <div className="organ-value"><b>{a.parameter}</b><span>{value == null ? '–' : `Ø ${num(value, digits(value))} ${a.einheit}`}</span></div>
            {v ? (
              <><div className="organ-value small muted">
                <span>Letzte 7 Tage bis {fmtDate(v.letzter_tag)} · 30 Tage davor Ø {num(v.mittel_30_tage, digits(v.mittel_30_tage))}</span>
                <span className={`verdict ${v.weicht_ab ? 'off' : 'ok'}`}>{v.weicht_ab ? 'weicht vom eigenen Verlauf ab' : 'wie üblich'}</span>
              </div><VerlaufFormel a={a} /></>
            ) : (
              <div className="small muted">
                Letzte 30 Tage{a.veraenderung_prozent != null && `, ${a.veraenderung_prozent > 0 ? '+' : ''}${num(a.veraenderung_prozent, 1)} % gegenüber den 30 Tagen davor`}{' '}
                {a.veraenderung_prozent != null && <VeraenderungFormel a={a} />}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CheckinListe({ c }) {
  return (
    <>
      <h4>Tages-Check-in vom {fmtDate(c.tag)}</h4>
      <ul className="organ-values">
        {c.angaben.map((a) => (
          <li key={a.name} className="organ-value"><b>{a.name}</b><span>{a.wert} von 5 {a.wert <= 2 && <span className="verdict off">niedrig eingeschätzt</span>}</span></li>
        ))}
        {c.kopf && <li className="organ-value"><b>Kopf</b><span className="verdict off">als unangenehm angetippt</span></li>}
        {(c.regionen || []).map((name) => (
          <li key={name} className="organ-value"><b>{name}</b><span className="verdict off">als unangenehm angetippt</span></li>
        ))}
      </ul>
    </>
  );
}

const STATUS = { bestaetigt: 'ärztlich bestätigt', verdacht: 'Verdacht', frueher: 'früher' };
const ART = { diagnose: 'Erkrankung', eingriff: 'Eingriff', ereignis: 'Ereignis', befund: 'Auffälligkeit' };
function Berichte({ list }) {
  return (
    <ul className="organ-values">
      {list.map((b, i) => (
        <li key={i}>
          <div className="organ-value">
            <b>{b.name}</b>
            <span>{STATUS[b.status] || ART[b.art] || ''}</span>
          </div>
          <div className="organ-value small muted">
            <span>{[b.quelle, b.datum && fmtPartial(b.datum)].filter(Boolean).join(' · ') || 'aus der Akte'}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function OrganDialog({ s, onClose }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const rest = s.werte.length - s.bewertet;
  return (
    <dialog ref={ref} className="dialog organ-dialog" aria-labelledby="organ-titel" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="organ-dialog-body">
        <div className="organ-dialog-head">
          <h3 id="organ-titel">{s.name}</h3>
          <button type="button" className="icon-btn" aria-label="Schließen" onClick={() => ref.current.close()}><X size={20} /></button>
        </div>
        {s.bewertet > 0 && <p><b>{s.im_bereich} von {plural(s.bewertet, 'Wert', 'Werten')}</b> im Referenzbereich <Formel id="organ-ring" name={s.name} values={[['Im Referenzbereich', s.im_bereich], ['Mit Referenzbereich', s.bewertet]]} calc={`${s.im_bereich} von ${s.bewertet} im Bereich`} /></p>}
        {rest > 0 && <p className="small muted">{plural(rest, 'Wert zählt', 'Werte zählen')} nicht mit, weil Referenzbereich oder Zahl fehlt.</p>}
        {s.werte.length > 0 && <Werte list={s.werte} />}
        {(s.berichte || []).length > 0 && <><h4>Aus Berichten und der Akte</h4><Berichte list={s.berichte} /></>}
        {s.checkin && <CheckinListe c={s.checkin} />}
        {s.apple.length > 0 && <><h4>Apple Health</h4><AppleListe list={s.apple} /></>}
        {!s.werte.length && !s.apple.length && !s.checkin && !(s.berichte || []).length && <p className="muted">Für dieses System gibt es noch keine Messwerte und keine Angaben aus Berichten. Deshalb bleibt der Ring grau.</p>}
      </div>
    </dialog>
  );
}

// ---- Körperkarte mit einem Ring pro Organsystem ----
export function Koerper() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    api('/api/body').then(setData).catch((e) => setError(e.message));
  }, []);

  const s = data?.systeme.find((x) => x.id === open);
  return (
    <Card title="Körper-Übersicht" icon={<Heart size={16} />} wide>
      {error && <div className="alert" role="alert">Fehler: {error}</div>}
      {data && (
        <div className="bodymap-wrap">
          <div className="bodymap">
            <Silhouette sex={localStorage.getItem('figSex') || 'm'} />
            <Skeleton sex={localStorage.getItem('figSex') || 'm'} />
            {data.systeme.map((x) => <Ring key={x.id} s={x} onOpen={setOpen} />)}
          </div>
          <div className="bodymap-side">
            <p className="hint small">Tippe auf einen Ring, um die einzelnen Werte zu sehen. «5 von 6» heißt: 5 von 6 Werten liegen im Referenzbereich deines Befunds. Es zählt immer die letzte Messung. Angaben aus Arztbriefen, etwa zu Knochen und Gelenken, stehen beim passenden Ring.</p>
            <ul className="lights small">
              <li><i className="gruen" />alle Werte im Referenzbereich, eigener Verlauf wie üblich</li>
              <li><i className="gelb" />ein Wert außerhalb des Referenzbereichs, oder etwas weicht vom eigenen Verlauf ab</li>
              <li><i className="rot" />weniger als die Hälfte der Werte im Referenzbereich</li>
              <li><i className="grau" />keine Daten oder nichts zum Vergleichen</li>
            </ul>
            <p className="small muted">Die Farbe zählt nur, wie viele Werte außerhalb liegen, nicht wie stark. Bei Apple Health vergleicht sie die letzten 7 Tage mit den 30 Tagen davor, beim Kopf und bei Knochen zählt der letzte Check-in (höchstens 7 Tage alt). Steht in der Akte eine Angabe aus einem Bericht und es gibt keine Laborwerte, wird der Ring gelb. Sie ist keine Diagnose. <Formel id="organ-ring" /></p>
            {data.apple.length > 0 && (
              <details>
                <summary>{plural(data.apple.length, 'Wert', 'Werte')} aus Apple Health ohne Bewertung</summary>
                <AppleListe list={data.apple} />
              </details>
            )}
            {data.ohne_zuordnung.length > 0 && (
              <details>
                <summary>{plural(data.ohne_zuordnung.length, 'Wert', 'Werte')} ohne Organsystem</summary>
                <Werte list={data.ohne_zuordnung} />
              </details>
            )}
            {(data.ohne_zuordnung_berichte || []).length > 0 && (
              <details>
                <summary>{plural(data.ohne_zuordnung_berichte.length, 'Angabe', 'Angaben')} aus Berichten ohne Organsystem</summary>
                <Berichte list={data.ohne_zuordnung_berichte} />
              </details>
            )}
            {data.ohne_datum > 0 && <p className="small muted">{plural(data.ohne_datum, 'Wert fehlt', 'Werte fehlen')} auf der Karte, weil kein gültiges Datum erkannt wurde.</p>}
          </div>
        </div>
      )}
      {s && <OrganDialog key={s.id} s={s} onClose={() => setOpen(null)} />}
    </Card>
  );
}
