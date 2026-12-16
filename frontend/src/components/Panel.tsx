interface Props extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  aside?: React.ReactNode;
}

export default function Panel({ title, aside, children, className = "", ...rest }: Props) {
  return (
    <section className={`flex min-h-0 min-w-0 flex-col bg-panel ${className}`} {...rest}>
      <header className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
        <h2 className="truncate font-semibold">{title}</h2>
        {aside && <div className="truncate text-xs text-muted">{aside}</div>}
      </header>
      {children}
    </section>
  );
}
