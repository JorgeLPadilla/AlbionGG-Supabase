export function AuthLayout({ children }) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-3xl font-bold tracking-tight text-primary">AlbionGG</h1>
          <p className="text-sm text-muted-foreground">Build manager para Albion Online</p>
        </div>
        {children}
      </div>
    </div>
  );
}
