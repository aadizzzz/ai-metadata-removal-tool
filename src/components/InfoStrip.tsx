import { ArrowUpRight, BookOpen } from 'lucide-react';
import guides from '../guides.json';

export function InfoStrip() {
  return (
    <section id="guides" className="pm-guide-library" aria-labelledby="guide-library-title">
      <div className="pm-library-heading">
        <span className="pm-library-icon">
          <BookOpen size={17} aria-hidden="true" />
        </span>
        <div>
          <h2 id="guide-library-title">Image privacy and format guides</h2>
          <p>Compare mobile imports, understand metadata, and choose what to remove.</p>
        </div>
      </div>
      <nav className="pm-library-grid" aria-label="Image privacy and format guides">
        {Object.entries(guides).map(([slug, guide]) => (
          <a className="pm-library-card" key={slug} href={'/' + slug + '/'}>
            <span className="pm-library-category">{guide.category}</span>
            <strong>{guide.title}</strong>
            <p>{guide.summary}</p>
            <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        ))}
      </nav>
    </section>
  );
}
