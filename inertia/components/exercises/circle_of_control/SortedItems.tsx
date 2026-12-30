import React from 'react'

/** Situations classées d'un même côté du cercle, relues sur la synthèse (#217). */
export const SortedItems: React.FC<{ title: string; items: string[] }> = ({ title, items }) => (
  <section>
    <h4 className="text-title-sm text-ink">{title}</h4>
    {items.length > 0 ? (
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
        {items.map((label) => (
          <li key={label}>{label}</li>
        ))}
      </ul>
    ) : (
      <p className="mt-3 text-sm text-muted">Aucune situation.</p>
    )}
  </section>
)
