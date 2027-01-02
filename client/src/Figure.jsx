import React from 'react';

// Selbst gezeichnete Silhouette, ohne fremde Bilder.
const SHAPES = {
  m: {
    head: { type: 'ellipse', cx: 100, cy: 38, rx: 24, ry: 31 },
    neck: { d: 'M90 62 Q100 66 110 62 L113 88 Q100 92 87 88 Z' },
    torso: { d: 'M74 84 Q100 78 126 84 Q146 90 152 108 Q154 130 150 152 Q148 172 144 190 Q142 204 140 216 L60 216 Q58 204 56 190 Q52 172 50 152 Q46 130 48 108 Q54 90 74 84 Z' },
    arm: { d: 'M146 96 Q168 98 172 124 L174 184 Q175 198 171 208 L168 262 Q167 270 171 282 L177 304 Q180 320 169 326 Q160 328 157 318 L152 282 Q150 270 151 258 L151 214 Q147 200 146 184 L142 124 Q141 102 146 96 Z' },
    leg: { d: 'M100 212 L138 212 Q141 242 139 270 Q137 292 135 304 Q134 330 132 360 Q131 378 133 390 Q135 398 129 402 L117 404 Q112 400 114 390 L116 340 Q116 316 114 300 Q110 280 104 252 Q100 234 100 212 Z' },
    brustRx: 38,
  },
  f: {
    head: { type: 'ellipse', cx: 100, cy: 38, rx: 22, ry: 29 },
    neck: { d: 'M91 60 Q100 64 109 60 L110 86 Q100 90 90 86 Z' },
    torso: { d: 'M76 84 Q100 80 124 84 Q138 90 142 106 Q140 124 134 140 Q126 156 126 170 Q128 190 142 204 Q150 214 142 222 L58 222 Q50 214 58 204 Q72 190 74 170 Q74 156 66 140 Q60 124 58 106 Q62 90 76 84 Z' },
    arm: { d: 'M140 98 Q158 100 162 124 L164 182 Q165 196 162 206 L160 262 Q159 270 163 282 L169 302 Q172 316 162 320 Q154 322 151 312 L146 282 Q144 270 145 258 L145 214 Q142 200 141 184 L138 124 Q137 104 140 98 Z' },
    leg: { d: 'M100 218 L140 218 Q145 246 141 272 Q139 292 136 304 Q134 330 132 360 Q131 378 133 390 Q135 398 129 402 L117 404 Q112 400 114 390 L116 340 Q116 316 114 300 Q110 280 104 252 Q100 234 100 218 Z' },
    brustRx: 34,
  },
};

const MIRROR = 'matrix(-1 0 0 1 200 0)';

// Eine Form; Ellipsen und Pfade werden gleich behandelt
function Shape({ def, mirror = false, ...rest }) {
  if (def.type === 'ellipse') {
    const { type, ...geo } = def;
    return <ellipse {...geo} {...rest} />;
  }
  return <path d={def.d} transform={mirror ? MIRROR : undefined} {...rest} />;
}

// Alle Formen der Silhouette, optional mit zusätzlichen Attributen (z. B. Klassen für Klicks)
function silhouette(S, extra = () => ({})) {
  const arm = (k) => <Shape key={k} def={S.arm} {...extra(k)} />;
  return [
    <Shape key="head" def={S.head} {...extra('kopf')} />,
    <Shape key="neck" def={S.neck} {...extra('hals')} />,
    <Shape key="torso" def={S.torso} />,
    arm('arme'),
    <Shape key="arm-m" def={S.arm} mirror {...extra('arme')} />,
    <Shape key="leg" def={S.leg} {...extra('beine')} />,
    <Shape key="leg-m" def={S.leg} mirror {...extra('beine')} />,
  ];
}

// Nur der Umriss, als Hintergrund für die Organ-Ringe. Die Haut bleibt die äussere Form.
export function Silhouette({ sex }) {
  return <svg viewBox="20 0 160 410" className="silhouette" aria-hidden="true">{silhouette(SHAPES[sex] || SHAPES.m)}</svg>;
}

// Selbst gezeichnetes Skelett, ohne fremde Vorlage. Liegt in der Silhouette, die Ringe bleiben davor.
const BONES = {
  m: {
    skull: { cx: 100, cy: 36, rx: 17, ry: 21 },
    jaw: 'M87 49 Q100 60 113 49',
    spine: 'M100 58 L100 214',
    clav: 'M74 90 Q100 98 126 90',
    ribs: ['M76 104 Q100 112 124 104', 'M74 116 Q100 126 126 116', 'M74 128 Q100 138 126 128', 'M76 140 Q100 150 124 140', 'M80 152 Q100 160 120 152'],
    pelvis: 'M74 198 Q100 188 126 198 Q134 214 120 224 Q100 216 80 224 Q66 214 74 198',
    arm: 'M126 96 L152 170 L160 252',
    leg: 'M114 222 L124 304 L122 390',
    knee: { cx: 121, cy: 306 },
  },
  f: {
    skull: { cx: 100, cy: 35, rx: 16, ry: 20 },
    jaw: 'M88 48 Q100 58 112 48',
    spine: 'M100 56 L100 216',
    clav: 'M76 90 Q100 97 124 90',
    ribs: ['M78 104 Q100 112 122 104', 'M76 116 Q100 125 124 116', 'M76 128 Q100 137 124 128', 'M78 140 Q100 149 122 140', 'M82 152 Q100 159 118 152'],
    pelvis: 'M70 200 Q100 188 130 200 Q138 216 122 226 Q100 216 78 226 Q62 216 70 200',
    arm: 'M122 96 L148 168 L156 248',
    leg: 'M116 224 L124 304 L122 390',
    knee: { cx: 121, cy: 306 },
  },
};

function BoneSide({ d, mirror = false }) {
  return <path d={d} transform={mirror ? MIRROR : undefined} />;
}

export function Skeleton({ sex }) {
  const b = BONES[sex] || BONES.m;
  return (
    <svg viewBox="20 0 160 410" className="skeleton" aria-hidden="true">
      <ellipse {...b.skull} />
      <path d={b.jaw} />
      <path d={b.spine} />
      <path d={b.clav} />
      {b.ribs.map((d) => <path key={d} d={d} />)}
      <path d={b.pelvis} />
      <BoneSide d={b.arm} />
      <BoneSide d={b.arm} mirror />
      <BoneSide d={b.leg} />
      <BoneSide d={b.leg} mirror />
      <circle cx={b.knee.cx} cy={b.knee.cy} r="5" />
      <circle cx={200 - b.knee.cx} cy={b.knee.cy} r="5" />
    </svg>
  );
}

function region(key, selected) {
  return { className: `region${selected.has(key) ? ' sel' : ''}`, 'data-r': key };
}

export default function Figure({ sex, view, selected, onToggle }) {
  const S = SHAPES[sex];
  const sel = selected;
  const base = (k) => ({});
  const clip = silhouette(S, base);

  const knie = (
    <>
      <ellipse {...region('knie', sel)} cx="121" cy="306" rx="16" ry="16" />
      <ellipse {...region('knie', sel)} cx="79" cy="306" rx="16" ry="16" />
    </>
  );
  const schulter = (
    <>
      <ellipse {...region('schulter', sel)} cx="58" cy="96" rx="22" ry="15" />
      <ellipse {...region('schulter', sel)} cx="142" cy="96" rx="22" ry="15" />
    </>
  );

  const regions =
    view === 'front' ? (
      <>
        <Shape def={S.head} {...region('kopf', sel)} />
        <Shape def={S.neck} {...region('hals', sel)} />
        {schulter}
        <ellipse {...region('brust', sel)} cx="100" cy="126" rx={S.brustRx} ry="22" />
        <rect {...region('bauch', sel)} x="68" y="152" width="64" height="60" rx="26" />
        {silhouette(S, (k) => (k === 'kopf' || k === 'hals' ? {} : k === 'arme' || k === 'beine' ? region(k, sel) : {})).slice(3, 7)}
        {knie}
      </>
    ) : (
      <>
        <Shape def={S.head} {...region('kopf', sel)} />
        <Shape def={S.neck} {...region('nacken', sel)} />
        {schulter}
        <rect {...region('rücken', sel)} x="66" y="104" width="68" height="50" rx="20" />
        <rect {...region('kreuz', sel)} x="74" y="156" width="52" height="48" rx="20" />
        <ellipse {...region('gesäß', sel)} cx="100" cy="212" rx="38" ry="14" />
        {silhouette(S, (k) => (k === 'arme' || k === 'beine' ? region(k, sel) : {})).slice(3, 7)}
        {knie}
      </>
    );

  const lines =
    view === 'front' ? (
      <>
        <path d="M84 88 Q100 93 116 88" />
        <path d="M100 102 Q101 124 100 146" strokeDasharray="2 3" />
        <path d="M86 166 Q100 170 114 166" />
        <path d="M86 184 Q100 188 114 184" />
        <ellipse cx="121" cy="306" rx="9" ry="8" />
        <ellipse cx="79" cy="306" rx="9" ry="8" />
        <path d="M68 226 Q100 232 132 226" strokeDasharray="2 3" />
      </>
    ) : (
      <>
        <path d="M100 98 L100 218" strokeDasharray="2 3" />
        <path d="M68 116 Q80 128 92 118" />
        <path d="M132 116 Q120 128 108 118" />
        <path d="M58 182 Q100 188 142 182" strokeDasharray="2 3" />
      </>
    );

  function onClick(e) {
    const el = e.target.closest('[data-r]');
    if (el) onToggle(el.getAttribute('data-r'));
  }

  return (
    <svg viewBox="0 0 200 420" className="figure" onClick={onClick} role="img" aria-label="Körperkarte">
      <defs>
        <clipPath id="sil">{clip}</clipPath>
      </defs>
      <g fill="var(--figure)">{clip}</g>
      <g clipPath="url(#sil)">{regions}</g>
      <g fill="none" stroke="var(--figure-line)" strokeWidth="1.2">{clip}</g>
      <g fill="none" stroke="var(--figure-detail)" strokeWidth="1" pointerEvents="none">{lines}</g>
    </svg>
  );
}

export const REGION_LABEL = {
  kopf: 'Kopf', hals: 'Hals', nacken: 'Nacken', schulter: 'Schulter', brust: 'Brust', bauch: 'Bauch',
  'rücken': 'Rücken', kreuz: 'Kreuz', 'gesäß': 'Gesäß', arme: 'Arme', beine: 'Beine', knie: 'Knie',
};
