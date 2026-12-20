import { Logo } from "@/components/primitives";

/** Public pages (board, post page): "Powered by Launchpad" footer. */
export default function PublicLayout({ children }: LayoutProps<"/[orgSlug]">) {
  return (
    <div className="flex flex-1 flex-col">
      {children}
      <footer className="border-t">
        <div className="text-muted-foreground mx-auto flex h-14 w-full max-w-240 items-center justify-center gap-2 px-6 text-xs font-medium">
          <Logo size={16} />
          Powered by Launchpad
        </div>
      </footer>
    </div>
  );
}
