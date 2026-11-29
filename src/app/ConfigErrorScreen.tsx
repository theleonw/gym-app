type Props = { issues: string[] };

/** Se muestra si el APK se compiló sin variables de entorno válidas, en lugar de una pantalla en blanco. */
export function ConfigErrorScreen({ issues }: Props) {
  return (
    <main className="safe-top safe-bottom flex min-h-full flex-col gap-6 p-6">
      <h1 className="text-2xl font-bold text-danger">Configuración incompleta</h1>
      <p className="text-muted">
        Esta versión de la app se compiló sin las variables necesarias. Revisa los secrets del repositorio en GitHub
        (Settings → Secrets and variables → Actions) y vuelve a compilar.
      </p>
      <ul className="flex flex-col gap-2">
        {issues.map((issue) => (
          <li key={issue} className="rounded-xl border border-border bg-surface p-3 font-mono text-sm break-words">
            {issue}
          </li>
        ))}
      </ul>
    </main>
  );
}
