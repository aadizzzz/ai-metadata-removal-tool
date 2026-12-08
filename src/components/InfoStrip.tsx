import guides from '../guides.json';
export function InfoStrip() {
  return (
    <nav aria-label="Guides" className="mt-12 border-t border-zinc-200 pt-6">
      <h2 className="font-semibold">Image privacy and format guides</h2>
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        {Object.entries(guides).map(([key, [title]]) => (
          <a className="underline underline-offset-4" key={key} href={'/' + key + '/'}>
            {title}
          </a>
        ))}
      </div>
    </nav>
  );
}
