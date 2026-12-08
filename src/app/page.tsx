import { Button } from "@/components/primitives";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Launchpad</h1>
      <p className="text-muted-foreground">
        Public feedback board, roadmap and changelog.
      </p>
      <Button>Get started</Button>
    </main>
  );
}
