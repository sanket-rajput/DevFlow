import { FAQ_ITEMS } from '../data/sandboxFixtures.js';

export function FaqSection() {
  return (
    <section id="faq" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <span className="section-coord">06 // FAQ</span>
            <h2 className="section-title">Common questions</h2>
            <p className="section-desc">
              Direct answers backed by the current server configuration and migrations.
            </p>
          </div>
        </div>

        <div className="faq-list">
          {FAQ_ITEMS.map((item) => (
            <details key={item.id} className="faq-item">
              <summary>
                <span>{item.question}</span>
                <span className="faq-plus" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="faq-answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
