import * as vscode from 'vscode';

export class HintPanel {
  public static currentPanel: HintPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private disposables: vscode.Disposable[] = [];

  private constructor(panel: vscode.WebviewPanel) {
    this.panel = panel;
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
  }

  public static createOrShow(explanation: string, errorContext: string, model: string): void {
    const column = vscode.ViewColumn.Beside;

    if (HintPanel.currentPanel) {
      HintPanel.currentPanel.panel.reveal(column, true);
      HintPanel.currentPanel.update(explanation, errorContext, model);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'biocodeHint',
      'BioCode AI Hint',
      { viewColumn: column, preserveFocus: true },
      { enableScripts: false, retainContextWhenHidden: true }
    );

    HintPanel.currentPanel = new HintPanel(panel);
    HintPanel.currentPanel.update(explanation, errorContext, model);
  }

  private update(explanation: string, errorContext: string, model: string): void {
    this.panel.webview.html = this.getHtml(explanation, errorContext, model);
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private renderMarkdown(md: string): string {
    let html = this.escapeHtml(md);

    // Code blocks ```...```
    html = html.replace(/```[\w]*\n([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
    // Inline code `...`
    html = html.replace(/`([^`]+)`/g, '<code class="inline">$1</code>');
    // Bold **...**
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Italic *...*
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    // Headings
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    // Numbered lists
    html = html.replace(/^\d+\.\s+(.+)$/gm, '<li>$1</li>');
    // Bullet lists
    html = html.replace(/^[-*]\s+(.+)$/gm, '<li>$1</li>');
    // Wrap consecutive <li> in <ul>
    html = html.replace(/(<li>.*<\/li>\n?)+/g, (match) => `<ul>${match}</ul>`);
    // Paragraphs / line breaks
    html = html.replace(/\n{2,}/g, '</p><p>');
    html = html.replace(/\n/g, '<br/>');

    return `<p>${html}</p>`;
  }

  private getHtml(explanation: string, errorContext: string, model: string): string {
    const rendered = this.renderMarkdown(explanation);
    const safeError = this.escapeHtml(errorContext || 'No specific error context captured.');
    const safeModel = this.escapeHtml(model);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BioCode AI Hint</title>
  <style>
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-editor-foreground);
      background: var(--vscode-editor-background);
      padding: 20px;
      line-height: 1.6;
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 12px;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
      margin-bottom: 14px;
    }
    .card {
      background: var(--vscode-editorWidget-background);
      border: 1px solid var(--vscode-editorWidget-border);
      border-radius: 8px;
      padding: 16px 20px;
      margin-bottom: 16px;
    }
    h1, h2, h3 {
      margin: 12px 0 8px;
      color: var(--vscode-editor-foreground);
    }
    ul {
      padding-left: 20px;
      margin: 8px 0;
    }
    li { margin-bottom: 6px; }
    pre {
      background: var(--vscode-textCodeBlock-background);
      padding: 12px;
      border-radius: 6px;
      overflow-x: auto;
    }
    code.inline {
      background: var(--vscode-textCodeBlock-background);
      padding: 2px 5px;
      border-radius: 4px;
      font-family: var(--vscode-editor-font-family);
    }
    .error-box {
      font-family: var(--vscode-editor-font-family);
      font-size: 12px;
      background: var(--vscode-textCodeBlock-background);
      padding: 10px 12px;
      border-left: 3px solid var(--vscode-editorError-foreground);
      border-radius: 4px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .label {
      font-size: 12px;
      font-weight: 600;
      opacity: 0.8;
      margin-bottom: 6px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <div class="badge">Local AI · ${safeModel}</div>
  <div class="card">
    ${rendered}
  </div>
  <div class="card">
    <div class="label">Original Error Context</div>
    <div class="error-box">${safeError}</div>
  </div>
</body>
</html>`;
  }

  public dispose(): void {
    HintPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      if (d) d.dispose();
    }
  }
}