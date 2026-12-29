import { FAQ_ITEMS } from '../data/sandboxFixtures.js';

export function FaqSection() {
  return (
    <section id="faq" className="section">
      <div className="container">
        <div className="section-head-slim">
          <h2 className="section-title-slim">
            Common <em>questions.</em>
          </h2>
          <span className="chip chip-silver mono">FAQ</span>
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
