import * as vscode from 'vscode';

export class HintPanel {
  private static currentPanel: vscode.WebviewPanel | undefined;

  public static show(title: string, errorText: string, aiExplanation: string): void {
    const column = vscode.ViewColumn.Beside;
    if (HintPanel.currentPanel) {
      HintPanel.currentPanel.reveal(column);
      HintPanel.currentPanel.webview.html = HintPanel.renderHtml(title, errorText, aiExplanation);
      return;
    }

    HintPanel.currentPanel = vscode.window.createWebviewPanel(
      'biocodeHintPanel',
      'BioCode AI Hint',
      column,
      { enableScripts: false }
    );

    HintPanel.currentPanel.webview.html = HintPanel.renderHtml(title, errorText, aiExplanation);
    HintPanel.currentPanel.onDidDispose(() => {
      HintPanel.currentPanel = undefined;
    });
  }

  private static escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private static renderHtml(title: string, errorText: string, explanation: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: var(--vscode-font-family); padding: 20px; line-height: 1.6; }
    .card { border: 1px solid var(--vscode-panel-border); border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    pre { background: var(--vscode-textCodeBlock-background); padding: 12px; border-radius: 6px; overflow-x: auto; }
    h2 { margin-top: 0; }
  </style>
</head>
<body>
  <h2>πΏ ${HintPanel.escapeHtml(title)}</h2>
  <div class="card">
    <h3>Friendly Breakdown (Local Ollama)</h3>
    <p>${HintPanel.escapeHtml(explanation).replace(/\n/g, '<br/>')}</p>
  </div>
  <div class="card">
    <h3>Original Error Context</h3>
    <pre>${HintPanel.escapeHtml(errorText)}</pre>
  </div>
</body>
</html>`;
  }
}
