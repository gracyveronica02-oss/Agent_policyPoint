import React, { useState } from 'react';
import PlanAwareAssistant from './components/PlanAwareAssistant.jsx';
import ClaimsTrustChecker from './components/ClaimsTrustChecker.jsx';
import { officialKnowledgeBase } from './ai/knowledgeBase.js';

export default function App() {
  const [activeView, setActiveView] = useState('assistant');
  const [selectedProductId, setSelectedProductId] = useState('');
  const selectedProduct = officialKnowledgeBase.products.find(
    (product) => product.product_id === selectedProductId,
  );

  return (
    <div className="pp-app">
      <header className="pp-header">
        <div>
          <span className="pp-eyebrow">POLICYPOINT · MEMBER D MODULE</span>
          <h1>Trust tools</h1>
          <p>Grounded plan answers and a local-only document consistency check.</p>
        </div>
        <nav className="pp-tabs" aria-label="Trust tools">
          <button
            type="button"
            className={activeView === 'assistant' ? 'is-active' : ''}
            onClick={() => setActiveView('assistant')}
          >
            Plan assistant
          </button>
          <button
            type="button"
            className={activeView === 'claims' ? 'is-active' : ''}
            onClick={() => setActiveView('claims')}
          >
            Claims Trust Test
          </button>
        </nav>
      </header>
      <main className="pp-main">
        {activeView === 'assistant' ? (
          <>
            <label className="pp-demo-context">
              Selected product context (optional)
              <select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)}>
                <option value="">No product selected</option>
                {officialKnowledgeBase.products.map((product) => (
                  <option value={product.product_id} key={product.product_id}>
                    {product.product_name} ({product.product_id})
                  </option>
                ))}
              </select>
            </label>
            <PlanAwareAssistant
              isOpen
              selectedProductId={selectedProduct?.product_id ?? null}
              selectedProductName={selectedProduct?.product_name ?? null}
            />
          </>
        ) : (
          <ClaimsTrustChecker />
        )}
      </main>
      <footer className="pp-footer">
        Fictional Saffron Life sample data only. Not financial, legal, or claims advice.
      </footer>
    </div>
  );
}
