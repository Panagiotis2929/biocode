import * as vscode from 'vscode';

export interface IdeSignals {
  errorCount: number;
  repeatedErrorCount: number;
  tabSwitchesPerMin: number;
  latestDiagnosticText: string;
  latestErrorFile: string;
}

export class SignalsTracker implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private tabSwitches: number[] = [];
  private errorHistory = new Map<string, { count: number; lastSeen: number }>();

  constructor() {
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(() => {
        const now = Date.now();
        this.tabSwitches.push(now);
        this.tabSwitches = this.tabSwitches.filter((t) => now - t < 60_000);
      })
    );
  }

  public snapshot(): IdeSignals {
    const now = Date.now();
    this.tabSwitches = this.tabSwitches.filter((t) => now - t < 60_000);

    const allDiagnostics = vscode.languages.getDiagnostics();
    let errorCount = 0;
    let latestDiagnosticText = '';
    let latestErrorFile = '';
    let maxRepeat = 0;

    for (const [uri, diags] of allDiagnostics) {
      for (const d of diags) {
        if (d.severity !== vscode.DiagnosticSeverity.Error) continue;
        errorCount++;
        const fileName = uri.fsPath.split(/[\\/]/).pop() ?? uri.fsPath;
        const key = `${fileName}:${d.message}`;
        const prev = this.errorHistory.get(key);
        if (prev && now - prev.lastSeen < 120_000) {
          prev.count += 1;
          prev.lastSeen = now;
          if (prev.count > maxRepeat) maxRepeat = prev.count;
        } else {
          this.errorHistory.set(key, { count: 1, lastSeen: now });
        }
        latestDiagnosticText = `${fileName} (line ${d.range.start.line + 1}): ${d.message}`;
        latestErrorFile = fileName;
      }
    }

    // Cleanup old error history entries
    for (const [k, v] of this.errorHistory.entries()) {
      if (now - v.lastSeen > 180_000) {
        this.errorHistory.delete(k);
      }
    }

    return {
      errorCount,
      repeatedErrorCount: maxRepeat,
      tabSwitchesPerMin: this.tabSwitches.length,
      latestDiagnosticText,
      latestErrorFile,
    };
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
