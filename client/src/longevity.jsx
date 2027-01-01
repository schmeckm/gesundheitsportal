import React from 'react';
import { Hourglass } from 'lucide-react';
import { Card } from './cards-a.jsx';

// ---- Biologisches Alter: die Berechnung folgt, der Bereich steht schon für weitere Karten ----
export function BiologischesAlter() {
  return (
    <Card title="Biologisches Alter" icon={<Hourglass size={16} />} wide>
      <p className="muted">Hier erscheint bald eine grobe Schätzung deines biologischen Alters aus deinen Blutwerten.</p>
    </Card>
  );
}
